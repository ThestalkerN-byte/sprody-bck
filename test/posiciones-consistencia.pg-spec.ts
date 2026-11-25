import { type UUID } from 'crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RecordMatchResult } from '../src/application/tournaments/record-match-result.js';
import { UpsertPrediction } from '../src/application/tournaments/upsert-prediction.js';
import { TournamentParticipant } from '../src/domain/tournament-participant/tournamentParticipant.js';
import { PgFixtureRepository } from '../src/infrastructure/persistence/pg-fixture.repository.js';
import { PgMatchResultRepository } from '../src/infrastructure/persistence/pg-match-result.repository.js';
import { PgPredictionRepository } from '../src/infrastructure/persistence/pg-prediction.repository.js';
import { PgStandingRepository } from '../src/infrastructure/persistence/pg-standing.repository.js';
import { PgTournamentParticipantRepository } from '../src/infrastructure/persistence/pg-tournament-participant.repository.js';
import { PgTournamentRepository } from '../src/infrastructure/persistence/pg-tournament.repository.js';
import { PgTournamentSupervisorRepository } from '../src/infrastructure/persistence/pg-tournament-supervisor.repository.js';
import { LIVE_RANKING_SQL } from './support/live-ranking.js';
import { PgTestDb, withKickoff } from './support/pg-test-db.js';

/**
 * Consistencia de la transición: el ranking que se lee de `posiciones` (escrito por la carga de
 * resultados con la regla del dominio) debe ser IDÉNTICO al ranking en vivo de la v1, que se
 * calcula solo desde marcadores y reglas. Escenario con empates, partidos pendientes, un
 * participante que se suma tarde, una corrección y pronósticos en otro torneo.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Consistencia: posiciones escritas vs. ranking en vivo', () => {
  const pg = new PgTestDb(url ?? '');
  const db = pg.db as never;
  const tournaments = new PgTournamentRepository(db);
  const supervisors = new PgTournamentSupervisorRepository(db);
  const participants = new PgTournamentParticipantRepository(db);
  const fixture = new PgFixtureRepository(db);
  const upsert = new UpsertPrediction(tournaments, supervisors, participants, new PgPredictionRepository(db));
  const record = withKickoff(pg, new RecordMatchResult(tournaments, supervisors, new PgMatchResultRepository(db)));
  const standings = new PgStandingRepository(db);

  let admin: UUID;
  let T: UUID;
  let other: UUID;

  const join = (t: UUID, u: UUID) => participants.add(new TournamentParticipant(t, u, new Date()));
  const as = (userId: UUID) => ({ userId, roles: ['JUGADOR'] });

  async function match(t: UUID, round: number): Promise<UUID> {
    const [a, b] = await Promise.all([
      fixture.addTeam(t, `L ${Math.random()}`),
      fixture.addTeam(t, `V ${Math.random()}`),
    ]);
    return (await fixture.createMatch({ tournamentId: t, round, homeTeamId: a.id, awayTeamId: b.id, date: null })).id;
  }

  beforeAll(async () => {
    admin = await pg.user('Admin', 'Consistencia', 'ADMIN');
    T = await pg.tournament(admin, { rounds: 3, exact: 3, winner: 1, prizePlaces: 2 });
    other = await pg.tournament(admin, { rounds: 1, exact: 5, winner: 2 });
    const names = ['Ana', 'Beto', 'Caro', 'Dani', 'Eli', 'Fede'];
    const users = await Promise.all(names.map((n) => pg.user(n, 'Cons', 'JUGADOR')));
    for (const u of users.slice(0, 5)) await join(T, u);
    await join(other, users[0]);
    await join(other, users[1]);

    const matches = [await match(T, 1), await match(T, 1), await match(T, 2), await match(T, 2), await match(T, 3)];
    const foreign = await match(other, 1);
    // Pronósticos [local, visitante] por usuario y partido (null = no pronostica).
    const grid: (readonly [number, number] | null)[][] = [
      [[2, 1], [0, 0], [1, 1], [3, 0], [1, 0]],
      [[1, 0], [0, 0], [2, 2], null, [0, 1]],
      [[2, 1], [1, 0], [1, 1], [3, 0], null],
      [[0, 2], null, null, [1, 0], [2, 2]],
      [null, null, null, null, null], // Eli nunca pronostica
    ];
    for (const [ui, row] of grid.entries()) {
      for (const [mi, p] of row.entries()) {
        if (p) await upsert.execute(as(users[ui]), T, matches[mi], { home: p[0], away: p[1] });
      }
    }
    await upsert.execute(as(users[0]), other, foreign, { home: 2, away: 1 });

    await record.execute({ userId: admin, roles: ['ADMIN'] }, T, matches[0], { home: 2, away: 1 });
    await record.execute({ userId: admin, roles: ['ADMIN'] }, T, matches[1], { home: 0, away: 0 });
    await record.execute({ userId: admin, roles: ['ADMIN'] }, T, matches[2], { home: 1, away: 1 });
    await record.execute({ userId: admin, roles: ['ADMIN'] }, T, matches[3], { home: 1, away: 0 });
    await record.execute({ userId: admin, roles: ['ADMIN'] }, T, matches[3], { home: 3, away: 0 }); // corrección
    await record.execute({ userId: admin, roles: ['ADMIN'] }, other, foreign, { home: 2, away: 1 });
    // matches[4] queda pendiente; Fede se suma tarde, sin pronósticos.
    await join(T, users[5]);
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  async function live(t: UUID, text: string | null = null) {
    const pattern = text ? `%${text}%` : null;
    const { rows } = await pg.pool.query(LIVE_RANKING_SQL, [t, pattern, null, 100, 0]);
    return rows.map((r) => ({
      position: Number(r.posicion),
      user: r.id,
      points: Number(r.puntos),
      exactHits: Number(r.aciertos_exactos),
      winnerHits: Number(r.aciertos_ganador),
      evaluated: Number(r.pronosticos_evaluados),
    }));
  }

  async function stored(t: UUID, text?: string) {
    const page = await standings.rank(t, text ? { text } : {}, { page: 1, limit: 100 });
    return page.items.map((r) => ({
      position: r.position,
      user: r.user.id,
      points: r.points,
      exactHits: r.exactHits,
      winnerHits: r.winnerHits,
      evaluated: r.evaluated,
    }));
  }

  it('mismo ranking completo (posición, puntos, aciertos y evaluados) en ambos torneos', async () => {
    const expected = await live(T);
    expect(expected).toHaveLength(6);
    expect(new Set(expected.map((r) => r.points)).size).toBeGreaterThan(1);
    expect(await stored(T)).toEqual(expected);
    expect(await stored(other)).toEqual(await live(other));
  });

  it('la tabla posiciones (filas crudas) coincide con el ranking en vivo, incluido premio', async () => {
    const { rows } = await pg.pool.query(
      `SELECT usuario_id AS user, puesto AS position, puntos AS points, aciertos AS "exactHits",
              aciertos_ganador AS "winnerHits", pronosticos_evaluados AS evaluated, recibe_premio
       FROM posiciones WHERE torneo_id = $1`,
      [T],
    );
    const byUser = new Map(rows.map((r) => [r.user, r]));
    for (const expected of await live(T)) {
      const { recibe_premio, ...row } = byUser.get(expected.user);
      expect(row).toEqual(expected);
      expect(recibe_premio).toBe(expected.position <= 2);
    }
    expect(rows).toHaveLength(6);
  });

  it('misma posición real al buscar', async () => {
    expect(await stored(T, 'Caro')).toEqual(await live(T, 'Caro'));
  });
});
