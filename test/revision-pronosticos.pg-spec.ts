import { type UUID } from 'crypto';
import { readFileSync } from 'fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ListStandings } from '../src/application/tournaments/list-standings.js';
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
 * Casos de la revisión de seguridad de pronósticos (openspec/changes/pronosticos-torneo):
 * carga masiva de primeros pronósticos, baja y reingreso, migración repetida y búsqueda por
 * email de quien no gestiona el torneo.
 */
const url = process.env.TEST_DATABASE_URL;
const MIGRATION = readFileSync(new URL('../database/migrations/2026-11-25-pronosticos.sql', import.meta.url), 'utf8');

describe.skipIf(!url)('Revisión de pronósticos contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const db = pg.db as never;
  const tournaments = new PgTournamentRepository(db);
  const supervisors = new PgTournamentSupervisorRepository(db);
  const participants = new PgTournamentParticipantRepository(db);
  const fixture = new PgFixtureRepository(db);
  const standings = new PgStandingRepository(db);
  const upsert = new UpsertPrediction(tournaments, supervisors, participants, new PgPredictionRepository(db));
  const record = withKickoff(pg, new RecordMatchResult(tournaments, supervisors, new PgMatchResultRepository(db)));
  const list = new ListStandings(tournaments, supervisors, participants, standings);

  let admin: UUID;
  const org = () => ({ userId: admin, roles: ['ADMIN'] });
  const as = (userId: UUID) => ({ userId, roles: ['JUGADOR'] });
  const join = (t: UUID, u: UUID) => participants.add(new TournamentParticipant(t, u, new Date()));

  async function newMatch(t: UUID, round: number): Promise<UUID> {
    const [a, b] = await Promise.all([
      fixture.addTeam(t, `L ${Math.random()}`),
      fixture.addTeam(t, `V ${Math.random()}`),
    ]);
    return (await fixture.createMatch({ tournamentId: t, round, homeTeamId: a.id, awayTeamId: b.id, date: null })).id;
  }

  /** Ranking leído de posiciones vs. el oráculo en vivo: posición, usuario y puntos. */
  async function compareWithLive(t: UUID): Promise<void> {
    const live = (await pg.pool.query(LIVE_RANKING_SQL, [t, null, null, 1000, 0])).rows.map((r) => ({
      position: Number(r.posicion),
      user: r.id,
      points: Number(r.puntos),
      exactHits: Number(r.aciertos_exactos),
    }));
    const page = await standings.rank(t, {}, { page: 1, limit: 1000 });
    const stored = page.items.map((r) => ({
      position: r.position,
      user: r.user.id,
      points: r.points,
      exactHits: r.exactHits,
    }));
    const byUser = (x: { user: string }, y: { user: string }) => x.user.localeCompare(y.user);
    expect(stored.sort(byUser)).toEqual(live.sort(byUser));
  }

  beforeAll(async () => {
    admin = await pg.user('Admin', 'Revision', 'ADMIN');
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  it('200 participantes cargan su primer pronóstico en paralelo: sin timeouts y puestos iguales al ranking en vivo', async () => {
    const t = await pg.tournament(admin, { rounds: 2, prizePlaces: 3 });
    const users = await Promise.all(Array.from({ length: 200 }, (_, i) => pg.user(`J${i}`, 'Masivo', 'JUGADOR')));
    for (const u of users) await join(t, u);
    // Un partido ya jugado: así el primer pronóstico sí recalcula puestos (el caso caro).
    const played = await newMatch(t, 1);
    await record.execute(org(), t, played, { home: 1, away: 0 });
    const open = await newMatch(t, 2);

    const started = Date.now();
    const results = await Promise.allSettled(
      users.map((u, i) => upsert.execute(as(u), t, open, { home: i % 3, away: (i + 1) % 2 })),
    );
    const elapsed = Date.now() - started;

    expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
    // Las escrituras del torneo se serializan con el lock: tiene que seguir siendo razonable.
    expect(elapsed).toBeLessThan(30_000);
    await compareWithLive(t);
  }, 60_000);

  it('baja, corrección y reingreso: los puntos del que vuelve se recalculan y no figura mientras no participa', async () => {
    const t = await pg.tournament(admin, { exact: 3, winner: 1 });
    const [a, b] = [await pg.user('Ana', 'Baja', 'JUGADOR'), await pg.user('Beto', 'Baja', 'JUGADOR')];
    await join(t, a);
    await join(t, b);
    const m = await newMatch(t, 1);
    await upsert.execute(as(a), t, m, { home: 2, away: 1 });
    await upsert.execute(as(b), t, m, { home: 0, away: 0 });
    await record.execute(org(), t, m, { home: 2, away: 1 }); // Ana exacto: 3 puntos

    // Baja de Ana: el trigger borra su fila de posiciones; el ranking no la muestra.
    await pg.pool.query('DELETE FROM torneo_participantes WHERE torneo_id = $1 AND usuario_id = $2', [t, a]);
    let page = await standings.rank(t, {}, { page: 1, limit: 10 });
    expect(page.items.map((r) => r.user.id)).toEqual([b]);
    expect(page.total).toBe(1);

    // Corrección mientras Ana no participa: su pronóstico no se puntúa (queda el valor viejo).
    await record.execute(org(), t, m, { home: 0, away: 0 }); // ahora acierta Beto
    const stale = await pg.pool.query('SELECT puntos_obtenidos FROM pronosticos WHERE partido_id = $1 AND usuario_id = $2', [m, a]);
    expect(stale.rows[0].puntos_obtenidos).toBe(3);

    // Reingreso: se re-puntúa con el resultado vigente (2-1 contra 0-0 = 0 puntos).
    await join(t, a);
    const fresh = await pg.pool.query('SELECT puntos_obtenidos FROM pronosticos WHERE partido_id = $1 AND usuario_id = $2', [m, a]);
    expect(fresh.rows[0].puntos_obtenidos).toBe(0);
    page = await standings.rank(t, {}, { page: 1, limit: 10 });
    expect(page.items.map((r) => [r.user.id, r.points, r.position])).toEqual([
      [b, 3, 1],
      [a, 0, 2],
    ]);
    await compareWithLive(t);
  });

  it('la migración corrida dos veces sobre una base con datos deja posiciones igual al recálculo', async () => {
    const t = await pg.tournament(admin, { exact: 3, winner: 1, prizePlaces: 1 });
    const users = await Promise.all(['Ana', 'Beto', 'Caro'].map((n) => pg.user(n, 'Migra', 'JUGADOR')));
    for (const u of users) await join(t, u);
    const [m1, m2] = [await newMatch(t, 1), await newMatch(t, 2)];
    await upsert.execute(as(users[0]), t, m1, { home: 1, away: 0 });
    await upsert.execute(as(users[1]), t, m1, { home: 2, away: 0 });
    await upsert.execute(as(users[2]), t, m2, { home: 1, away: 1 });
    await record.execute(org(), t, m1, { home: 1, away: 0 });
    await record.execute(org(), t, m2, { home: 1, away: 1 });

    // Se ensucia lo que escribe la API, como en una base anterior a la migración.
    await pg.pool.query(
      `UPDATE pronosticos pr SET puntos_obtenidos = NULL
       FROM partidos pa JOIN rondas r ON r.id = pa.ronda_id
       WHERE pa.id = pr.partido_id AND r.torneo_id = $1`,
      [t],
    );
    await pg.pool.query(
      `UPDATE posiciones SET puntos = 0, aciertos = 0, aciertos_ganador = 0, pronosticos_evaluados = 0,
              primer_pronostico = NULL, puesto = NULL, recibe_premio = false
       WHERE torneo_id = $1`,
      [t],
    );

    await pg.pool.query(MIGRATION);
    await pg.pool.query(MIGRATION);

    await compareWithLive(t);
    const prize = await pg.pool.query('SELECT usuario_id FROM posiciones WHERE torneo_id = $1 AND recibe_premio', [t]);
    expect(prize.rows.map((r) => r.usuario_id)).toEqual([users[0]]);
  });

  it('un jugador que no gestiona el torneo busca por email exacto: no encuentra a nadie', async () => {
    const t = await pg.tournament(admin);
    const [a, b] = [await pg.user('Ana', 'Email', 'JUGADOR'), await pg.user('Beto', 'Email', 'JUGADOR')];
    await join(t, a);
    await join(t, b);
    const { rows } = await pg.pool.query<{ email: string }>('SELECT email FROM usuarios WHERE id = $1', [b]);
    const email = rows[0].email;

    const asPlayer = await list.execute(as(a), t, { page: 1, limit: 20, search: email });
    expect(asPlayer.items).toEqual([]);
    const anonymous = await list.execute(null, t, { page: 1, limit: 20, search: email });
    expect(anonymous.items).toEqual([]);
    // Quien gestiona el torneo sí lo encuentra (control).
    const asOrganizer = await list.execute(org(), t, { page: 1, limit: 20, search: email });
    expect(asOrganizer.items.map((r) => r.user.id)).toEqual([b]);
  });
});
