import { Injectable } from '@nestjs/common';
import { type UUID } from 'crypto';
import { type MatchStatus } from '../../domain/match/iMatch.js';
import {
  PredictionRepository,
  type MyPredictions,
  type PredictionGuard,
  type PredictionMatchSnapshot,
  type PredictionView,
  type SavePredictionsCommand,
} from '../../domain/prediction/prediction.repository.js';
import {
  PredictionRejectedError,
  TournamentNotFoundError,
} from '../../application/tournaments/errors.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { isRaisedException } from './pg-errors.js';
import { toFixtureMatch } from './pg-fixture.repository.js';
import { touchFirstPrediction } from './standings-writer.js';
import { lockTournament } from './tournament-lock.js';

/** Partidos pedidos ($2) que son del torneo ($1), con la hora de la base. */
const SNAPSHOTS_SQL = `
  SELECT p.id, p.estado, p.fecha, t.fecha_limite_pronosticos, now() AS ahora
  FROM partidos p
  JOIN rondas r ON r.id = p.ronda_id
  JOIN torneos t ON t.id = r.torneo_id
  WHERE r.torneo_id = $1 AND p.id = ANY($2::uuid[])`;

/**
 * Upsert idempotente: editar no toca created_at (desempata el ranking) y si no cambió nada no
 * escribe (no mueve updated_at). $1 partidos, $2 jugador, $3 quien carga, $4/$5 marcadores.
 */
const UPSERT_SQL = `
  INSERT INTO pronosticos (partido_id, usuario_id, cargado_por_usuario_id, marcador_local, marcador_visitante)
  SELECT x.partido_id, $2, $3, x.marcador_local, x.marcador_visitante
  FROM unnest($1::uuid[], $4::int[], $5::int[]) AS x(partido_id, marcador_local, marcador_visitante)
  ON CONFLICT (partido_id, usuario_id) DO UPDATE
    SET marcador_local = EXCLUDED.marcador_local,
        marcador_visitante = EXCLUDED.marcador_visitante,
        cargado_por_usuario_id = EXCLUDED.cargado_por_usuario_id
    WHERE (pronosticos.marcador_local, pronosticos.marcador_visitante, pronosticos.cargado_por_usuario_id)
          IS DISTINCT FROM
          (EXCLUDED.marcador_local, EXCLUDED.marcador_visitante, EXCLUDED.cargado_por_usuario_id)
  RETURNING id, (xmax = 0) AS creado`;

/** Estado final de los pronósticos del jugador ($1) para los partidos pedidos ($2). */
const READ_BACK_SQL = `
  SELECT id, partido_id, marcador_local, marcador_visitante, puntos_obtenidos,
         (cargado_por_usuario_id <> usuario_id) AS por_supervisor, updated_at
  FROM pronosticos
  WHERE usuario_id = $1 AND partido_id = ANY($2::uuid[])`;

/** Partidos del torneo ($1) con el pronóstico del jugador ($2); $3 jornada o null. */
const MINE_SQL = `
  SELECT p.id, r.numero AS ronda, p.fecha, p.estado, p.marcador_local, p.marcador_visitante,
         el.id AS local_id, eql.nombre AS local_nombre, ev.id AS visitante_id, eqv.nombre AS visitante_nombre,
         pr.id AS pr_id, pr.marcador_local AS pr_local, pr.marcador_visitante AS pr_visitante,
         pr.puntos_obtenidos AS pr_puntos, pr.updated_at AS pr_updated_at,
         (pr.cargado_por_usuario_id <> pr.usuario_id) AS pr_por_supervisor
  FROM partidos p
  JOIN rondas r ON r.id = p.ronda_id AND r.torneo_id = $1
  JOIN torneo_equipos el ON el.id = p.torneo_equipo_local_id
  JOIN equipos eql ON eql.id = el.equipo_id
  JOIN torneo_equipos ev ON ev.id = p.torneo_equipo_visitante_id
  JOIN equipos eqv ON eqv.id = ev.equipo_id
  LEFT JOIN pronosticos pr ON pr.partido_id = p.id AND pr.usuario_id = $2
  WHERE ($3::int IS NULL OR r.numero = $3)
  ORDER BY r.numero, p.fecha NULLS LAST, p.created_at, p.id
  LIMIT 500`;

interface PredictionRow {
  id: UUID;
  partido_id: UUID;
  marcador_local: number;
  marcador_visitante: number;
  puntos_obtenidos: number | null;
  por_supervisor: boolean;
  updated_at: Date;
}

interface MineRow {
  id: UUID;
  ronda: number;
  fecha: Date | null;
  estado: MatchStatus;
  marcador_local: number | null;
  marcador_visitante: number | null;
  local_id: UUID;
  local_nombre: string;
  visitante_id: UUID;
  visitante_nombre: string;
  pr_id: UUID | null;
  pr_local: number | null;
  pr_visitante: number | null;
  pr_puntos: number | null;
  pr_updated_at: Date | null;
  pr_por_supervisor: boolean | null;
}

@Injectable()
export class PgPredictionRepository extends PredictionRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async save(command: SavePredictionsCommand, guard: PredictionGuard): Promise<PredictionView[]> {
    const { tournamentId, userId, loadedBy, predictions } = command;
    const matchIds = predictions.map((p) => p.matchId);
    return this.db.withTransaction(async (client) => {
      // Mismo lock que la carga de resultados: un pronóstico no se cuela después del 'jugado'.
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      const found = await client.query<{
        id: UUID;
        estado: MatchStatus;
        fecha: Date | null;
        fecha_limite_pronosticos: Date | null;
        ahora: Date;
      }>(SNAPSHOTS_SQL, [tournamentId, matchIds]);
      const snapshots = new Map<UUID, PredictionMatchSnapshot>(
        found.rows.map((r) => [
          r.id,
          {
            matchId: r.id,
            status: r.estado,
            date: r.fecha,
            tournamentDeadline: r.fecha_limite_pronosticos,
            now: r.ahora,
          },
        ]),
      );
      guard(snapshots);

      let written: { id: UUID; creado: boolean }[];
      try {
        written = (
          await client.query<{ id: UUID; creado: boolean }>(UPSERT_SQL, [
            matchIds,
            userId,
            loadedBy,
            predictions.map((p) => p.home),
            predictions.map((p) => p.away),
          ])
        ).rows;
      } catch (error) {
        // Triggers: el jugador sin rol JUGADOR, o quien carga no es el jugador ni supervisor.
        if (isRaisedException(error)) throw new PredictionRejectedError();
        throw error;
      }
      const createdIds = written.filter((w) => w.creado).map((w) => w.id);
      await touchFirstPrediction(client, tournamentId, userId, createdIds);

      const rows = (await client.query<PredictionRow>(READ_BACK_SQL, [userId, matchIds])).rows;
      const byMatch = new Map(rows.map((r) => [r.partido_id, r]));
      const created = new Set(createdIds);
      return matchIds.flatMap((matchId) => {
        const row = byMatch.get(matchId);
        return row ? [toPredictionView(row, created.has(row.id))] : [];
      });
    });
  }

  async listMine(tournamentId: UUID, userId: UUID, round: number | null): Promise<MyPredictions> {
    const [rows, meta] = await Promise.all([
      this.db.query<MineRow>(MINE_SQL, [tournamentId, userId, round]),
      this.db.query<{ fecha_limite_pronosticos: Date | null; ahora: Date }>(
        'SELECT fecha_limite_pronosticos, now() AS ahora FROM torneos WHERE id = $1',
        [tournamentId],
      ),
    ]);
    return {
      tournamentDeadline: meta.rows[0]?.fecha_limite_pronosticos ?? null,
      now: meta.rows[0]?.ahora ?? new Date(),
      rows: rows.rows.map((r) => ({
        match: toFixtureMatch(r),
        prediction:
          r.pr_id === null
            ? null
            : toPredictionView(
                {
                  id: r.pr_id,
                  partido_id: r.id,
                  marcador_local: Number(r.pr_local),
                  marcador_visitante: Number(r.pr_visitante),
                  puntos_obtenidos: r.pr_puntos,
                  por_supervisor: r.pr_por_supervisor === true,
                  updated_at: r.pr_updated_at ?? new Date(0),
                },
                false,
              ),
      })),
    };
  }
}

function toPredictionView(row: PredictionRow, created: boolean): PredictionView {
  return {
    id: row.id,
    matchId: row.partido_id,
    home: Number(row.marcador_local),
    away: Number(row.marcador_visitante),
    points: row.puntos_obtenidos === null ? null : Number(row.puntos_obtenidos),
    loadedBySupervisor: row.por_supervisor,
    updatedAt: row.updated_at,
    created,
  };
}
