import { Injectable } from '@nestjs/common';
import { type UUID } from 'crypto';
import { type MatchStatus } from '../../domain/match/iMatch.js';
import {
  MatchResultRepository,
  type RecordResultCommand,
  type RecordResultSummary,
  type ResultGuard,
} from '../../domain/match/match-result.repository.js';
import { scorePrediction, scoringRulesFromRows } from '../../domain/prediction/scoring.js';
import {
  MatchNotFoundError,
  TournamentNotFoundError,
} from '../../application/tournaments/errors.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { findFixtureMatch } from './pg-fixture.repository.js';
import { recalcPlaces, recalcTotals } from './standings-writer.js';
import { lockTournament } from './tournament-lock.js';

/** Partido del torneo bloqueado para la carga, con la hora de la base. */
const LOCK_MATCH_SQL = `
  SELECT p.id, p.estado, p.fecha, p.marcador_local, p.marcador_visitante, now() AS ahora,
         t.fecha_limite_pronosticos
  FROM partidos p JOIN rondas r ON r.id = p.ronda_id JOIN torneos t ON t.id = r.torneo_id
  WHERE p.id = $2 AND r.torneo_id = $1
  FOR UPDATE OF p`;

const SET_RESULT_SQL = `
  UPDATE partidos
  SET marcador_local = $2, marcador_visitante = $3, estado = 'jugado',
      resultado_cargado_por = $4, resultado_cargado_en = now()
  WHERE id = $1`;

/**
 * Pronósticos del partido de jugadores que siguen participando ($2 torneo): el trigger de
 * pronósticos rechazaría actualizar el de alguien que dejó el torneo.
 */
const PREDICTIONS_SQL = `
  SELECT pr.id, pr.marcador_local, pr.marcador_visitante
  FROM pronosticos pr
  WHERE pr.partido_id = $1
    AND EXISTS (SELECT 1 FROM torneo_participantes tp
                WHERE tp.torneo_id = $2 AND tp.usuario_id = pr.usuario_id)`;

/** Escribe los puntos calculados en TS ($1 ids, $2 puntos); solo las filas que cambian. */
const SET_POINTS_SQL = `
  UPDATE pronosticos pr
  SET puntos_obtenidos = x.puntos
  FROM unnest($1::uuid[], $2::int[]) AS x(id, puntos)
  WHERE pr.id = x.id AND pr.puntos_obtenidos IS DISTINCT FROM x.puntos`;

@Injectable()
export class PgMatchResultRepository extends MatchResultRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async record(command: RecordResultCommand, guard: ResultGuard): Promise<RecordResultSummary> {
    const { tournamentId, matchId, score, recordedBy } = command;
    return this.db.withTransaction(async (client) => {
      // 1) Mutex del torneo: serializa cargas de resultados entre sí y contra pronósticos.
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      // 2) Partido del torneo (uno de otro torneo no aparece: 404).
      const locked = await client.query<{
        id: UUID;
        estado: MatchStatus;
        fecha: Date | null;
        marcador_local: number | null;
        marcador_visitante: number | null;
        ahora: Date;
        fecha_limite_pronosticos: Date | null;
      }>(LOCK_MATCH_SQL, [tournamentId, matchId]);
      const row = locked.rows[0];
      guard(
        row
          ? {
              matchId: row.id,
              status: row.estado,
              date: row.fecha,
              now: row.ahora,
              predictionDeadline: row.fecha_limite_pronosticos,
            }
          : null,
      );
      if (!row) throw new MatchNotFoundError();

      const wasPlayed = row.estado === 'jugado';
      const sameScore =
        wasPlayed && row.marcador_local === score.home && row.marcador_visitante === score.away;

      // 3) Puntos de cada pronóstico con la regla del dominio (fuente de verdad única).
      const predictions = await client.query<{
        id: UUID;
        marcador_local: number;
        marcador_visitante: number;
      }>(PREDICTIONS_SQL, [matchId, tournamentId]);

      if (sameScore) {
        // Idempotente: mismo marcador, mismo estado; no se reescribe ni se recalcula.
        const match = await findFixtureMatch(client, tournamentId, matchId);
        if (!match) throw new MatchNotFoundError();
        return {
          match,
          evaluatedPredictions: predictions.rows.length,
          updatedStandings: 0,
          correction: false,
        };
      }

      await client.query(SET_RESULT_SQL, [matchId, score.home, score.away, recordedBy]);
      const rules = scoringRulesFromRows(
        (
          await client.query<{ codigo: string; puntos: number }>(
            'SELECT codigo, puntos FROM torneo_reglas_puntuacion WHERE torneo_id = $1',
            [tournamentId],
          )
        ).rows.map((r) => ({ code: r.codigo, points: Number(r.puntos) })),
      );
      const scored = predictions.rows.map((p) => ({
        id: p.id,
        points: scorePrediction(
          { home: Number(p.marcador_local), away: Number(p.marcador_visitante) },
          score,
          rules,
        ).points,
      }));
      await client.query(SET_POINTS_SQL, [scored.map((s) => s.id), scored.map((s) => s.points)]);

      // 4) Recálculo completo del torneo (evita errores incrementales en correcciones).
      const changed = new Set([
        ...(await recalcTotals(client, tournamentId)),
        ...(await recalcPlaces(client, tournamentId)),
      ]);

      const match = await findFixtureMatch(client, tournamentId, matchId);
      if (!match) throw new MatchNotFoundError();
      return {
        match,
        evaluatedPredictions: scored.length,
        updatedStandings: changed.size,
        correction: wasPlayed,
      };
    });
  }
}
