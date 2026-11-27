import { Injectable } from '@nestjs/common';
import { type UUID } from 'crypto';
import {
  defaultRound,
  type CreateMatchCommand,
  type DeleteGuard,
  type DeleteMatchCommand,
  type DeleteMatchSummary,
  type FixtureMatch,
  type RoundFixture,
  type RoundSummary,
  type TeamRef,
  type UpdateMatchCommand,
} from '../../domain/match/fixture.js';
import { FixtureRepository } from '../../domain/match/fixture.repository.js';
import { type MatchStatus } from '../../domain/match/iMatch.js';
import {
  DuplicateTeamError,
  MatchNotEditableError,
  MatchNotFoundError,
  RoundNotFoundError,
  TeamAlreadyPlaysInRoundError,
  TeamHasMatchesError,
  TeamNotFoundError,
  TournamentNotFoundError,
} from '../../application/tournaments/errors.js';
import { throwIfErrors } from '../../application/auth/validation.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { isUniqueViolation } from './pg-errors.js';
import { recalcPlaces, recalcTotals } from './standings-writer.js';
import { lockTournament, type Queryable } from './tournament-lock.js';

/** Un partido por id, siempre acotado al torneo ($1): un partido de otro torneo no aparece. */
const MATCH_BY_ID_SQL = `
  SELECT p.id, r.numero AS ronda, p.fecha, p.estado, p.marcador_local, p.marcador_visitante,
         el.id AS local_id, eql.nombre AS local_nombre, ev.id AS visitante_id, eqv.nombre AS visitante_nombre
  FROM partidos p
  JOIN rondas r ON r.id = p.ronda_id
  JOIN torneo_equipos el ON el.id = p.torneo_equipo_local_id
  JOIN equipos eql ON eql.id = el.equipo_id
  JOIN torneo_equipos ev ON ev.id = p.torneo_equipo_visitante_id
  JOIN equipos eqv ON eqv.id = ev.equipo_id
  WHERE r.torneo_id = $1 AND p.id = $2`;

/** Partidos de una jornada del torneo. */
const MATCHES_BY_ROUND_SQL = `
  SELECT p.id, r.numero AS ronda, p.fecha, p.estado, p.marcador_local, p.marcador_visitante,
         el.id AS local_id, eql.nombre AS local_nombre, ev.id AS visitante_id, eqv.nombre AS visitante_nombre
  FROM partidos p
  JOIN rondas r ON r.id = p.ronda_id
  JOIN torneo_equipos el ON el.id = p.torneo_equipo_local_id
  JOIN equipos eql ON eql.id = el.equipo_id
  JOIN torneo_equipos ev ON ev.id = p.torneo_equipo_visitante_id
  JOIN equipos eqv ON eqv.id = ev.equipo_id
  WHERE r.torneo_id = $1 AND r.numero = $2
  ORDER BY p.fecha NULLS LAST, p.created_at, p.id`;

const ROUND_SUMMARY_SQL = `
  SELECT r.numero, count(p.id)::int AS partidos,
         (count(p.id) FILTER (WHERE p.estado = 'pendiente'))::int AS pendientes
  FROM rondas r
  LEFT JOIN partidos p ON p.ronda_id = r.id
  WHERE r.torneo_id = $1
  GROUP BY r.numero
  ORDER BY r.numero`;

/** Equipos del torneo que figuran entre los ids pedidos ($2): sirve para validar pertenencia. */
const TEAMS_IN_TOURNAMENT_SQL = `
  SELECT id FROM torneo_equipos WHERE torneo_id = $1 AND id = ANY($2::uuid[])`;

/** Algún equipo de $2 ya juega en la ronda $1 (excluyendo el partido $3 al editar). */
const TEAM_BUSY_IN_ROUND_SQL = `
  SELECT 1 FROM partidos
  WHERE ronda_id = $1
    AND ($3::uuid IS NULL OR id <> $3)
    AND (torneo_equipo_local_id = ANY($2::uuid[]) OR torneo_equipo_visitante_id = ANY($2::uuid[]))
  LIMIT 1`;

/** Partido del torneo ($1) bloqueado para borrarlo, con la cantidad de pronósticos. */
const LOCK_MATCH_FOR_DELETE_SQL = `
  SELECT p.id, p.estado,
         (SELECT count(*)::int FROM pronosticos pr WHERE pr.partido_id = p.id) AS pronosticos
  FROM partidos p JOIN rondas r ON r.id = p.ronda_id
  WHERE r.torneo_id = $1 AND p.id = $2
  FOR UPDATE OF p`;

/** Los pronósticos caen por `pronosticos_partido_id_fk ON DELETE CASCADE`; la ronda queda. */
const DELETE_MATCH_SQL = 'DELETE FROM partidos WHERE id = $1';

interface MatchRow {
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
}

export function toFixtureMatch(row: MatchRow): FixtureMatch {
  return {
    id: row.id,
    round: Number(row.ronda),
    date: row.fecha,
    status: row.estado,
    home: { id: row.local_id, name: row.local_nombre },
    away: { id: row.visitante_id, name: row.visitante_nombre },
    homeScore: row.marcador_local === null ? null : Number(row.marcador_local),
    awayScore: row.marcador_visitante === null ? null : Number(row.marcador_visitante),
  };
}

/** Lee un partido del torneo con equipos y nombres (proyección del fixture). */
export async function findFixtureMatch(
  client: Queryable,
  tournamentId: UUID,
  matchId: UUID,
): Promise<FixtureMatch | null> {
  const result = await client.query<MatchRow>(MATCH_BY_ID_SQL, [tournamentId, matchId]);
  return result.rows[0] ? toFixtureMatch(result.rows[0]) : null;
}

@Injectable()
export class PgFixtureRepository extends FixtureRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async addTeam(tournamentId: UUID, name: string): Promise<TeamRef> {
    return this.db.withTransaction(async (client) => {
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      const duplicate = await client.query(
        `SELECT 1 FROM torneo_equipos te JOIN equipos e ON e.id = te.equipo_id
         WHERE te.torneo_id = $1 AND lower(e.nombre) = lower($2)`,
        [tournamentId, name],
      );
      if (duplicate.rows.length > 0) throw new DuplicateTeamError();

      // `equipos` se identifica solo por nombre: se reutiliza si ya existe en otro torneo.
      const existing = await client.query<{ id: UUID; nombre: string }>(
        `SELECT id, nombre FROM equipos WHERE lower(nombre) = lower($1)
         ORDER BY created_at, id LIMIT 1`,
        [name],
      );
      const team =
        existing.rows[0] ??
        (
          await client.query<{ id: UUID; nombre: string }>(
            'INSERT INTO equipos (nombre) VALUES ($1) RETURNING id, nombre',
            [name],
          )
        ).rows[0];
      try {
        const link = await client.query<{ id: UUID }>(
          'INSERT INTO torneo_equipos (torneo_id, equipo_id) VALUES ($1, $2) RETURNING id',
          [tournamentId, team.id],
        );
        return { id: link.rows[0].id, name: team.nombre };
      } catch (error) {
        if (isUniqueViolation(error)) throw new DuplicateTeamError();
        throw error;
      }
    });
  }

  async removeTeam(tournamentId: UUID, teamId: UUID): Promise<void> {
    await this.db.withTransaction(async (client) => {
      // Bajo el lock del torneo nadie crea ni edita partidos en paralelo (rechaza finalizado).
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      const team = await client.query<{ partidos: number }>(
        `SELECT (SELECT count(*)::int FROM partidos p
                 WHERE p.torneo_equipo_local_id = te.id OR p.torneo_equipo_visitante_id = te.id) AS partidos
         FROM torneo_equipos te
         WHERE te.torneo_id = $1 AND te.id = $2
         FOR UPDATE OF te`,
        [tournamentId, teamId],
      );
      const row = team.rows[0];
      if (!row) throw new TeamNotFoundError();
      const matches = Number(row.partidos);
      if (matches > 0) throw new TeamHasMatchesError(matches);
      await client.query('DELETE FROM torneo_equipos WHERE id = $1', [teamId]);
    });
  }

  async listTeams(tournamentId: UUID): Promise<TeamRef[]> {
    const result = await this.db.query<{ id: UUID; nombre: string }>(
      `SELECT te.id, e.nombre FROM torneo_equipos te JOIN equipos e ON e.id = te.equipo_id
       WHERE te.torneo_id = $1
       ORDER BY lower(e.nombre), te.id
       LIMIT 1000`,
      [tournamentId],
    );
    return result.rows.map((r) => ({ id: r.id, name: r.nombre }));
  }

  async createMatch(command: CreateMatchCommand): Promise<FixtureMatch> {
    const { tournamentId, round, homeTeamId, awayTeamId, date } = command;
    return this.db.withTransaction(async (client) => {
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      const ronda = await client.query<{ id: UUID }>(
        'SELECT id FROM rondas WHERE torneo_id = $1 AND numero = $2',
        [tournamentId, round],
      );
      const roundId = ronda.rows[0]?.id;
      if (!roundId) throw new RoundNotFoundError();
      await assertTeamsAvailable(client, tournamentId, roundId, [homeTeamId, awayTeamId], null);

      const inserted = await client.query<{ id: UUID }>(
        `INSERT INTO partidos (ronda_id, torneo_equipo_local_id, torneo_equipo_visitante_id, fecha)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [roundId, homeTeamId, awayTeamId, date],
      );
      const match = await findFixtureMatch(client, tournamentId, inserted.rows[0].id);
      if (!match) throw new MatchNotFoundError();
      return match;
    });
  }

  async updateMatch(command: UpdateMatchCommand): Promise<FixtureMatch> {
    const { tournamentId, matchId } = command;
    return this.db.withTransaction(async (client) => {
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      const current = await client.query<{
        ronda_id: UUID;
        estado: MatchStatus;
        fecha: Date | null;
        local_id: UUID;
        visitante_id: UUID;
        con_pronosticos: boolean;
      }>(
        `SELECT p.ronda_id, p.estado, p.fecha,
                p.torneo_equipo_local_id AS local_id, p.torneo_equipo_visitante_id AS visitante_id,
                EXISTS (SELECT 1 FROM pronosticos pr WHERE pr.partido_id = p.id) AS con_pronosticos
         FROM partidos p JOIN rondas r ON r.id = p.ronda_id
         WHERE p.id = $2 AND r.torneo_id = $1
         FOR UPDATE OF p`,
        [tournamentId, matchId],
      );
      const row = current.rows[0];
      if (!row) throw new MatchNotFoundError();
      if (row.estado !== 'pendiente') {
        throw new MatchNotEditableError('No se puede editar un partido ya jugado');
      }
      if (row.con_pronosticos) {
        throw new MatchNotEditableError('No se puede editar un partido que ya tiene pronósticos');
      }

      const home = command.homeTeamId ?? row.local_id;
      const away = command.awayTeamId ?? row.visitante_id;
      if (home === away) {
        throwIfErrors([{ field: 'visitanteId', message: 'Debe ser distinto del equipo local' }]);
      }
      const date = command.date === undefined ? row.fecha : command.date;
      if (home !== row.local_id || away !== row.visitante_id) {
        await assertTeamsAvailable(client, tournamentId, row.ronda_id, [home, away], matchId);
      }
      await client.query(
        `UPDATE partidos
         SET torneo_equipo_local_id = $2, torneo_equipo_visitante_id = $3, fecha = $4
         WHERE id = $1`,
        [matchId, home, away, date],
      );
      const match = await findFixtureMatch(client, tournamentId, matchId);
      if (!match) throw new MatchNotFoundError();
      return match;
    });
  }

  async deleteMatch(command: DeleteMatchCommand, guard: DeleteGuard): Promise<DeleteMatchSummary> {
    const { tournamentId, matchId } = command;
    return this.db.withTransaction(async (client) => {
      // 1) Mutex del torneo (rechaza finalizado): serializa contra pronósticos y resultados.
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      // 2) Partido del torneo bloqueado, con sus pronósticos contados bajo el lock.
      const locked = await client.query<{ id: UUID; estado: MatchStatus; pronosticos: number }>(
        LOCK_MATCH_FOR_DELETE_SQL,
        [tournamentId, matchId],
      );
      const row = locked.rows[0];
      guard(
        row
          ? { matchId: row.id, status: row.estado, predictions: Number(row.pronosticos) }
          : null,
      );
      if (!row) throw new MatchNotFoundError();

      // 3) Foto previa para la auditoría, y baja.
      const match = await findFixtureMatch(client, tournamentId, matchId);
      if (!match) throw new MatchNotFoundError();
      await client.query(DELETE_MATCH_SQL, [matchId]);

      // 4) Sin pronósticos no cambia nada de lo que suma o desempata: no se toca `posiciones`.
      const deletedPredictions = Number(row.pronosticos);
      let updatedStandings = 0;
      if (deletedPredictions > 0) {
        const totals = await recalcTotals(client, tournamentId);
        const places = totals.length > 0 ? await recalcPlaces(client, tournamentId) : [];
        updatedStandings = new Set([...totals, ...places]).size;
      }
      return { match, deletedPredictions, updatedStandings };
    });
  }

  async roundFixture(tournamentId: UUID, round: number | null): Promise<RoundFixture | null> {
    const summary = await this.db.query<{ numero: number; partidos: number; pendientes: number }>(
      ROUND_SUMMARY_SQL,
      [tournamentId],
    );
    const rounds: RoundSummary[] = summary.rows.map((r) => ({
      number: Number(r.numero),
      matches: Number(r.partidos),
      pending: Number(r.pendientes),
    }));
    const selected = round ?? defaultRound(rounds);
    if (selected === null || !rounds.some((r) => r.number === selected)) return null;

    const matches = await this.db.query<MatchRow>(MATCHES_BY_ROUND_SQL, [
      tournamentId,
      selected,
    ]);
    const now = await this.db.query<{ ahora: Date }>('SELECT now() AS ahora');
    return {
      round: selected,
      rounds,
      matches: matches.rows.map(toFixtureMatch),
      now: now.rows[0].ahora,
    };
  }
}

/** Los dos equipos son del torneo y ninguno juega otro partido en esa ronda. */
async function assertTeamsAvailable(
  client: Queryable,
  tournamentId: UUID,
  roundId: UUID,
  teamIds: UUID[],
  excludeMatchId: UUID | null,
): Promise<void> {
  const teams = await client.query(TEAMS_IN_TOURNAMENT_SQL, [tournamentId, teamIds]);
  if (teams.rows.length !== new Set(teamIds).size) throw new TeamNotFoundError();
  const busy = await client.query(TEAM_BUSY_IN_ROUND_SQL, [roundId, teamIds, excludeMatchId]);
  if (busy.rows.length > 0) throw new TeamAlreadyPlaysInRoundError();
}
