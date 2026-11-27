import { type UUID } from 'crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DeleteMatch } from '../src/application/tournaments/delete-match.js';
import {
  MatchHasPredictionsError,
  MatchNotEditableError,
  MatchNotFoundError,
  NotAllowedToManageTournamentError,
  TournamentFinishedError,
} from '../src/application/tournaments/errors.js';
import { FinishTournament } from '../src/application/tournaments/finish-tournament.js';
import { RecordMatchResult } from '../src/application/tournaments/record-match-result.js';
import { UpsertPrediction } from '../src/application/tournaments/upsert-prediction.js';
import { type MatchDeletionAuditEntry } from '../src/domain/match/match-deletion-audit.js';
import { TournamentParticipant } from '../src/domain/tournament-participant/tournamentParticipant.js';
import { PgFixtureRepository } from '../src/infrastructure/persistence/pg-fixture.repository.js';
import { PgMatchResultRepository } from '../src/infrastructure/persistence/pg-match-result.repository.js';
import { PgPredictionRepository } from '../src/infrastructure/persistence/pg-prediction.repository.js';
import { PgTournamentParticipantRepository } from '../src/infrastructure/persistence/pg-tournament-participant.repository.js';
import { PgTournamentRepository } from '../src/infrastructure/persistence/pg-tournament.repository.js';
import { PgTournamentSupervisorRepository } from '../src/infrastructure/persistence/pg-tournament-supervisor.repository.js';
import { LIVE_RANKING_SQL } from './support/live-ranking.js';
import { PgTestDb, withKickoff } from './support/pg-test-db.js';

/**
 * Eliminar un partido (DELETE /torneos/:torneoId/partidos/:partidoId) contra Postgres real:
 * transacción con el lock del torneo, CASCADE de pronósticos, recálculo de posiciones,
 * concurrencia con pronósticos y resultados, y rollback.
 * Ejecutar: TEST_DATABASE_URL=postgres://... npm run test:pg
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Eliminar partido contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const db = pg.db as never;
  const tournaments = new PgTournamentRepository(db);
  const supervisors = new PgTournamentSupervisorRepository(db);
  const participants = new PgTournamentParticipantRepository(db);
  const fixture = new PgFixtureRepository(db);
  const upsert = new UpsertPrediction(tournaments, supervisors, participants, new PgPredictionRepository(db));
  const rawRecord = new RecordMatchResult(tournaments, supervisors, new PgMatchResultRepository(db));
  const record = withKickoff(pg, rawRecord);
  const finish = new FinishTournament(tournaments);
  const audited: MatchDeletionAuditEntry[] = [];
  const del = new DeleteMatch(tournaments, supervisors, fixture, { record: (e) => audited.push(e) });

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

  const exists = async (m: UUID) =>
    (await pg.pool.query('SELECT 1 FROM partidos WHERE id = $1', [m])).rows.length === 1;
  const predictionsOf = async (m: UUID) =>
    Number((await pg.pool.query('SELECT count(*) AS n FROM pronosticos WHERE partido_id = $1', [m])).rows[0].n);

  /** Filas crudas de `posiciones` del torneo, por usuario. */
  async function standings(t: UUID) {
    const { rows } = await pg.pool.query(
      `SELECT usuario_id, puntos, aciertos, aciertos_ganador, pronosticos_evaluados, primer_pronostico,
              puesto, recibe_premio
       FROM posiciones WHERE torneo_id = $1 ORDER BY usuario_id`,
      [t],
    );
    return rows;
  }

  /** `posiciones` coincide con el oráculo en vivo (calculado solo desde marcadores y reglas). */
  async function expectConsistent(t: UUID) {
    const live = await pg.pool.query(LIVE_RANKING_SQL, [t, null, null, 100, 0]);
    const stored = new Map((await standings(t)).map((r) => [r.usuario_id, r]));
    expect(live.rows.length).toBeGreaterThan(0);
    expect(stored.size).toBe(live.rows.length);
    for (const r of live.rows) {
      expect(stored.get(r.id), r.nombre).toMatchObject({
        puesto: Number(r.posicion),
        puntos: Number(r.puntos),
        aciertos: Number(r.aciertos_exactos),
        aciertos_ganador: Number(r.aciertos_ganador),
        pronosticos_evaluados: Number(r.pronosticos_evaluados),
      });
    }
    // primer_pronostico = MIN(created_at) de los pronósticos que quedan (o null).
    const firsts = await pg.pool.query(
      `SELECT tp.usuario_id, MIN(pr.created_at) AS primero
       FROM torneo_participantes tp
       LEFT JOIN (pronosticos pr JOIN partidos pa ON pa.id = pr.partido_id
                  JOIN rondas r ON r.id = pa.ronda_id AND r.torneo_id = $1)
              ON pr.usuario_id = tp.usuario_id
       WHERE tp.torneo_id = $1 GROUP BY tp.usuario_id`,
      [t],
    );
    for (const f of firsts.rows) {
      expect(stored.get(f.usuario_id)?.primer_pronostico ?? null).toEqual(f.primero);
    }
  }

  /** Cuántas sesiones de esta base esperan un lock. */
  async function lockWaiters(): Promise<number> {
    const { rows } = await pg.pool.query(
      `SELECT count(*)::int AS n FROM pg_stat_activity
       WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    return rows[0].n;
  }

  async function waitForLockWaiters(n: number): Promise<void> {
    for (let i = 0; i < 200; i++) {
      if ((await lockWaiters()) >= n) return;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`No hubo ${n} sesiones esperando el lock`);
  }

  /**
   * Corre dos operaciones sobre el torneo en un orden forzado: un bloqueador toma el lock del
   * torneo, `first` queda esperando, después `second`, y al soltar el lock la cola de Postgres
   * las atiende en ese orden.
   */
  async function inOrder<A, B>(t: UUID, first: () => Promise<A>, second: () => Promise<B>) {
    const blocker: pg.PoolClient = await pg.pool.connect();
    try {
      await blocker.query('BEGIN');
      await blocker.query('SELECT 1 FROM torneos WHERE id = $1 FOR NO KEY UPDATE', [t]);
      const p1 = first();
      p1.catch(() => undefined);
      await waitForLockWaiters(1);
      const p2 = second();
      p2.catch(() => undefined);
      await waitForLockWaiters(2);
      await blocker.query('COMMIT');
      const [r1, r2] = await Promise.allSettled([p1, p2]);
      return [r1, r2] as const;
    } finally {
      blocker.release();
    }
  }

  beforeAll(async () => {
    admin = await pg.user('Admin', 'Eliminar', 'ADMIN');
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  it('pendiente sin pronósticos: se borra, la ronda queda (0 partidos) y posiciones no cambia', async () => {
    const t = await pg.tournament(admin, { rounds: 2 });
    const a = await pg.user('Ana', 'Elim', 'JUGADOR');
    await join(t, a);
    const keep = await newMatch(t, 1);
    await upsert.execute(as(a), t, keep, { home: 1, away: 0 });
    const m = await newMatch(t, 2);
    const before = await standings(t);
    audited.length = 0;

    await expect(del.execute(org(), t, m, false)).resolves.toBeUndefined();

    expect(await exists(m)).toBe(false);
    expect(await exists(keep)).toBe(true);
    const view = await fixture.roundFixture(t, 2);
    expect(view?.matches).toEqual([]);
    expect(view?.rounds).toEqual([
      { number: 1, matches: 1, pending: 1 },
      { number: 2, matches: 0, pending: 0 },
    ]);
    expect(await standings(t)).toEqual(before);
    expect(audited).toEqual([
      expect.objectContaining({
        tournamentId: t, matchId: m, round: 2, status: 'pendiente', date: null,
        deletedPredictions: 0, updatedStandings: 0, actorId: admin,
      }),
    ]);
  });

  it('con pronósticos y sin flag: 409 con la cantidad y no se borra nada', async () => {
    const t = await pg.tournament(admin);
    const players = await Promise.all(['A', 'B', 'C'].map((n) => pg.user(n, 'Elim', 'JUGADOR')));
    for (const p of players) await join(t, p);
    const m = await newMatch(t, 1);
    for (const p of players) await upsert.execute(as(p), t, m, { home: 1, away: 1 });
    const before = await standings(t);
    audited.length = 0;

    const error = await del.execute(org(), t, m, false).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MatchHasPredictionsError);
    expect((error as MatchHasPredictionsError).predictions).toBe(3);
    expect(await exists(m)).toBe(true);
    expect(await predictionsOf(m)).toBe(3);
    expect(await standings(t)).toEqual(before);
    expect(audited).toEqual([]);
  });

  it('con flag: borra los pronósticos, mueve el primer pronóstico y posiciones = oráculo (con jugado y empates)', async () => {
    const t = await pg.tournament(admin, { rounds: 3, exact: 3, winner: 1, prizePlaces: 1 });
    const [ana, beto, caro, dani] = await Promise.all(
      ['Ana', 'Beto', 'Caro', 'Dani'].map((n) => pg.user(n, 'Elim', 'JUGADOR')),
    );
    for (const u of [ana, beto, caro, dani]) await join(t, u);
    const played = await newMatch(t, 1);
    const doomed = await newMatch(t, 2);
    const later = await newMatch(t, 3);

    // Ana y Beto pronostican primero el partido que se va a borrar: desempatan por eso.
    await upsert.execute(as(ana), t, doomed, { home: 2, away: 0 });
    await upsert.execute(as(beto), t, doomed, { home: 0, away: 0 });
    await upsert.execute(as(caro), t, played, { home: 1, away: 0 });
    await upsert.execute(as(ana), t, played, { home: 1, away: 0 });
    await upsert.execute(as(beto), t, played, { home: 1, away: 0 });
    await upsert.execute(as(ana), t, later, { home: 0, away: 1 });
    // Dani solo pronosticó el partido que se borra: se queda sin primer pronóstico.
    await upsert.execute(as(dani), t, doomed, { home: 1, away: 1 });
    await record.execute(org(), t, played, { home: 1, away: 0 }); // Ana, Beto y Caro: exacto (3)

    const before = new Map((await standings(t)).map((r) => [r.usuario_id, r]));
    // Antes: empate en 3 puntos y 1 exacto; desempata el primer pronóstico (Ana, Beto, Caro).
    expect([ana, beto, caro].map((u) => before.get(u)?.puesto)).toEqual([1, 2, 3]);
    expect(before.get(ana)?.recibe_premio).toBe(true);
    await expectConsistent(t);
    audited.length = 0;

    await del.execute(org(), t, doomed, true);

    expect(await exists(doomed)).toBe(false);
    expect(await predictionsOf(doomed)).toBe(0);
    const after = new Map((await standings(t)).map((r) => [r.usuario_id, r]));
    // Caro pasa a tener el pronóstico más antiguo de los que quedan: sube al 1.
    expect([caro, ana, beto].map((u) => after.get(u)?.puesto)).toEqual([1, 2, 3]);
    expect(after.get(caro)?.recibe_premio).toBe(true);
    expect(after.get(ana)?.recibe_premio).toBe(false);
    expect(after.get(ana)?.primer_pronostico).not.toEqual(before.get(ana)?.primer_pronostico);
    expect(after.get(dani)?.primer_pronostico).toBeNull();
    expect(after.get(caro)?.primer_pronostico).toEqual(before.get(caro)?.primer_pronostico);
    await expectConsistent(t);
    expect(audited).toEqual([
      expect.objectContaining({ matchId: doomed, round: 2, deletedPredictions: 3 }),
    ]);
    expect(audited[0].updatedStandings).toBeGreaterThanOrEqual(4);
  });

  it('jugado: 409 partido_jugado (aun con el flag) y no cambia nada', async () => {
    const t = await pg.tournament(admin);
    const a = await pg.user('Ana', 'Elim', 'JUGADOR');
    await join(t, a);
    const m = await newMatch(t, 1);
    await upsert.execute(as(a), t, m, { home: 1, away: 0 });
    await record.execute(org(), t, m, { home: 1, away: 0 });
    const before = await standings(t);
    const match = await pg.pool.query('SELECT estado, marcador_local FROM partidos WHERE id = $1', [m]);

    for (const flag of [false, true]) {
      const error = await del.execute(org(), t, m, flag).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(MatchNotEditableError);
      expect((error as MatchNotEditableError).reason).toBe('partido_jugado');
    }
    expect((await pg.pool.query('SELECT estado, marcador_local FROM partidos WHERE id = $1', [m])).rows).toEqual(
      match.rows,
    );
    expect(await predictionsOf(m)).toBe(1);
    expect(await standings(t)).toEqual(before);
  });

  it('partido de otro torneo: 404 y el partido sigue', async () => {
    const t = await pg.tournament(admin);
    const other = await pg.tournament(admin);
    const foreign = await newMatch(other, 1);
    await expect(del.execute(org(), t, foreign, true)).rejects.toBeInstanceOf(MatchNotFoundError);
    expect(await exists(foreign)).toBe(true);
  });

  it('quien no gestiona: 403 sin borrar; un supervisor de ese torneo sí puede', async () => {
    const t = await pg.tournament(admin);
    const m = await newMatch(t, 1);
    const sup = await pg.user('Sofi', 'Elim', 'SUPERVISOR');
    await expect(del.execute({ userId: sup, roles: ['SUPERVISOR'] }, t, m, false)).rejects.toBeInstanceOf(
      NotAllowedToManageTournamentError,
    );
    expect(await exists(m)).toBe(true);
    await pg.pool.query('INSERT INTO torneo_supervisores (torneo_id, usuario_id) VALUES ($1, $2)', [t, sup]);
    await del.execute({ userId: sup, roles: ['SUPERVISOR'] }, t, m, false);
    expect(await exists(m)).toBe(false);
  });

  it('torneo finalizado: 409 en el caso de uso y bajo el lock del repositorio', async () => {
    const t = await pg.tournament(admin);
    const m = await newMatch(t, 1);
    await record.execute(org(), t, m, { home: 0, away: 0 });
    const pending = await newMatch(t, 2);
    // Borrar el último pendiente habilita finalizar.
    await del.execute(org(), t, pending, false);
    await finish.execute(org(), t);
    await expect(del.execute(org(), t, m, true)).rejects.toBeInstanceOf(TournamentFinishedError);
    await expect(
      fixture.deleteMatch({ tournamentId: t, matchId: m, deletePredictions: true }, () => undefined),
    ).rejects.toBeInstanceOf(TournamentFinishedError);
    expect(await exists(m)).toBe(true);
  });

  describe('concurrencia (dos conexiones, orden forzado con el lock del torneo)', () => {
    it('pronóstico primero: la eliminación sin flag responde 409 con_pronosticos', async () => {
      const t = await pg.tournament(admin);
      const a = await pg.user('Ana', 'Carrera', 'JUGADOR');
      await join(t, a);
      const m = await newMatch(t, 1);
      const [pred, deletion] = await inOrder(
        t,
        () => upsert.execute(as(a), t, m, { home: 1, away: 0 }),
        () => del.execute(org(), t, m, false),
      );
      expect(pred.status).toBe('fulfilled');
      expect(deletion.status === 'rejected' && deletion.reason).toBeInstanceOf(MatchHasPredictionsError);
      expect(await exists(m)).toBe(true);
      expect(await predictionsOf(m)).toBe(1);
    });

    it('pronóstico primero: la eliminación con flag también lo borra y recalcula', async () => {
      const t = await pg.tournament(admin);
      const a = await pg.user('Ana', 'Carrera', 'JUGADOR');
      await join(t, a);
      const m = await newMatch(t, 1);
      const [pred, deletion] = await inOrder(
        t,
        () => upsert.execute(as(a), t, m, { home: 1, away: 0 }),
        () => del.execute(org(), t, m, true),
      );
      expect(pred.status).toBe('fulfilled');
      expect(deletion.status).toBe('fulfilled');
      expect(await exists(m)).toBe(false);
      expect(await predictionsOf(m)).toBe(0);
      await expectConsistent(t);
    });

    it('eliminación primero: el pronóstico responde 404 y no queda nada', async () => {
      const t = await pg.tournament(admin);
      const a = await pg.user('Ana', 'Carrera', 'JUGADOR');
      await join(t, a);
      const m = await newMatch(t, 1);
      const [deletion, pred] = await inOrder(
        t,
        () => del.execute(org(), t, m, false),
        () => upsert.execute(as(a), t, m, { home: 1, away: 0 }),
      );
      expect(deletion.status).toBe('fulfilled');
      expect(pred.status === 'rejected' && pred.reason).toBeInstanceOf(MatchNotFoundError);
      expect(await exists(m)).toBe(false);
      expect(await predictionsOf(m)).toBe(0);
    });

    it('resultado primero: la eliminación responde 409 partido_jugado y los puntos quedan', async () => {
      const t = await pg.tournament(admin);
      const a = await pg.user('Ana', 'Carrera', 'JUGADOR');
      await join(t, a);
      const m = await newMatch(t, 1);
      await upsert.execute(as(a), t, m, { home: 1, away: 0 });
      await pg.kickoff(m);
      const [result, deletion] = await inOrder(
        t,
        () => rawRecord.execute(org(), t, m, { home: 1, away: 0 }),
        () => del.execute(org(), t, m, true),
      );
      expect(result.status).toBe('fulfilled');
      expect(deletion.status === 'rejected' && deletion.reason).toBeInstanceOf(MatchNotEditableError);
      expect(await exists(m)).toBe(true);
      await expectConsistent(t);
      expect((await standings(t))[0]).toMatchObject({ puntos: 3 });
    });

    it('eliminación primero: la carga del resultado responde 404 y no quedan puntos', async () => {
      const t = await pg.tournament(admin);
      const a = await pg.user('Ana', 'Carrera', 'JUGADOR');
      await join(t, a);
      const m = await newMatch(t, 1);
      await upsert.execute(as(a), t, m, { home: 1, away: 0 });
      await pg.kickoff(m);
      const [deletion, result] = await inOrder(
        t,
        () => del.execute(org(), t, m, true),
        () => rawRecord.execute(org(), t, m, { home: 1, away: 0 }),
      );
      expect(deletion.status).toBe('fulfilled');
      expect(result.status === 'rejected' && result.reason).toBeInstanceOf(MatchNotFoundError);
      expect(await exists(m)).toBe(false);
      await expectConsistent(t);
      expect((await standings(t))[0]).toMatchObject({ puntos: 0, primer_pronostico: null });
    });

    it('finalizar en paralelo: nunca se borra un partido de un torneo finalizado', async () => {
      // Eliminación primero: era el último pendiente, así que después se puede finalizar.
      const t1 = await pg.tournament(admin);
      const played1 = await newMatch(t1, 1);
      await record.execute(org(), t1, played1, { home: 0, away: 0 });
      const pending1 = await newMatch(t1, 2);
      const [del1, fin1] = await inOrder(
        t1,
        () => del.execute(org(), t1, pending1, false),
        () => finish.execute(org(), t1),
      );
      expect(del1.status).toBe('fulfilled');
      expect(fin1.status).toBe('fulfilled');
      expect(await exists(pending1)).toBe(false);

      // Finalización primero: el partido jugado no se puede borrar y el torneo ya cerró bajo el lock.
      const t2 = await pg.tournament(admin);
      const played2 = await newMatch(t2, 1);
      await record.execute(org(), t2, played2, { home: 0, away: 0 });
      const [fin2, del2] = await inOrder(
        t2,
        () => finish.execute(org(), t2),
        () => del.execute(org(), t2, played2, true),
      );
      expect(fin2.status).toBe('fulfilled');
      expect(del2.status === 'rejected' && del2.reason).toBeInstanceOf(TournamentFinishedError);
      expect(await exists(played2)).toBe(true);
    });

    it('doble eliminación: la segunda responde 404', async () => {
      const t = await pg.tournament(admin);
      const m = await newMatch(t, 1);
      audited.length = 0;
      const [first, second] = await inOrder(
        t,
        () => del.execute(org(), t, m, false),
        () => del.execute(org(), t, m, false),
      );
      expect(first.status).toBe('fulfilled');
      expect(second.status === 'rejected' && second.reason).toBeInstanceOf(MatchNotFoundError);
      expect(audited).toHaveLength(1);
    });

    it('en paralelo sin forzar el orden: siempre uno de los dos resultados válidos', async () => {
      for (let i = 0; i < 5; i++) {
        const t = await pg.tournament(admin);
        const a = await pg.user('Ana', 'Carrera', 'JUGADOR');
        await join(t, a);
        const m = await newMatch(t, 1);
        const [pred, deletion] = await Promise.allSettled([
          upsert.execute(as(a), t, m, { home: 1, away: 0 }),
          del.execute(org(), t, m, false),
        ]);
        if (deletion.status === 'fulfilled') {
          expect(pred.status === 'rejected' && pred.reason).toBeInstanceOf(MatchNotFoundError);
          expect(await exists(m)).toBe(false);
        } else {
          expect(pred.status).toBe('fulfilled');
          expect(deletion.reason).toBeInstanceOf(MatchHasPredictionsError);
          expect(await predictionsOf(m)).toBe(1);
        }
      }
    });
  });

  it('rollback: si el recálculo de posiciones falla, el partido y sus pronósticos siguen', async () => {
    const t = await pg.tournament(admin);
    const a = await pg.user('Ana', 'Rollback', 'JUGADOR');
    await join(t, a);
    const m = await newMatch(t, 1);
    await upsert.execute(as(a), t, m, { home: 1, away: 0 });
    const before = await standings(t);

    // Misma base, pero la escritura de `posiciones` falla dentro de la transacción.
    const failing = {
      query: pg.db.query,
      withTransaction: <T>(op: (client: pg.PoolClient) => Promise<T>) =>
        pg.db.withTransaction((client) =>
          op(
            new Proxy(client, {
              get(target, prop, receiver) {
                if (prop !== 'query') return Reflect.get(target, prop, receiver);
                return (sql: string, params?: unknown[]) => {
                  if (/INSERT INTO posiciones/.test(sql)) throw new Error('recálculo forzado a fallar');
                  return target.query(sql, params);
                };
              },
            }),
          ),
        ),
    };
    const failingFixture = new PgFixtureRepository(failing as never);
    await expect(
      failingFixture.deleteMatch({ tournamentId: t, matchId: m, deletePredictions: true }, () => undefined),
    ).rejects.toThrow('recálculo forzado a fallar');

    expect(await exists(m)).toBe(true);
    expect(await predictionsOf(m)).toBe(1);
    expect(await standings(t)).toEqual(before);
  });
});
