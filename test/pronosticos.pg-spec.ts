import { type UUID } from 'crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  MatchNotFoundError,
  NotTournamentParticipantError,
  PredictionClosedError,
  ResultNotAllowedError,
  TournamentLockedError,
} from '../src/application/tournaments/errors.js';
import { RecordMatchResult } from '../src/application/tournaments/record-match-result.js';
import { UpsertPrediction } from '../src/application/tournaments/upsert-prediction.js';
import { UpsertPredictionsBulk } from '../src/application/tournaments/upsert-predictions-bulk.js';
import { ListMyPredictions } from '../src/application/tournaments/list-my-predictions.js';
import { TournamentParticipant } from '../src/domain/tournament-participant/tournamentParticipant.js';
import { PgFixtureRepository } from '../src/infrastructure/persistence/pg-fixture.repository.js';
import { PgMatchResultRepository } from '../src/infrastructure/persistence/pg-match-result.repository.js';
import { PgPredictionRepository } from '../src/infrastructure/persistence/pg-prediction.repository.js';
import { PgTournamentParticipantRepository } from '../src/infrastructure/persistence/pg-tournament-participant.repository.js';
import { PgTournamentRepository } from '../src/infrastructure/persistence/pg-tournament.repository.js';
import { PgTournamentSupervisorRepository } from '../src/infrastructure/persistence/pg-tournament-supervisor.repository.js';
import { PgTestDb, withKickoff } from './support/pg-test-db.js';

/**
 * Pronósticos, carga de resultados y escritura de posiciones contra Postgres real, con los casos
 * de uso y repositorios reales (transacciones reales, incluida concurrencia).
 * Ejecutar: TEST_DATABASE_URL=postgres://... npm run test:pg
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Pronósticos y resultados contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const db = pg.db as never;
  const tournaments = new PgTournamentRepository(db);
  const supervisors = new PgTournamentSupervisorRepository(db);
  const participants = new PgTournamentParticipantRepository(db);
  const fixture = new PgFixtureRepository(db);
  const predictions = new PgPredictionRepository(db);
  const results = new PgMatchResultRepository(db);
  const upsert = new UpsertPrediction(tournaments, supervisors, participants, predictions);
  const bulk = new UpsertPredictionsBulk(tournaments, participants, predictions);
  const mine = new ListMyPredictions(tournaments, participants, predictions);
  const realRecord = new RecordMatchResult(tournaments, supervisors, results);
  const record = withKickoff(pg, realRecord);

  let admin: UUID;
  const org = () => ({ userId: admin, roles: ['ADMIN'] });
  const as = (userId: UUID) => ({ userId, roles: ['JUGADOR'] });

  async function newMatch(t: UUID, round: number, date: Date | null = null): Promise<UUID> {
    const [a, b] = await Promise.all([
      fixture.addTeam(t, `L ${Math.random()}`),
      fixture.addTeam(t, `V ${Math.random()}`),
    ]);
    const m = await fixture.createMatch({ tournamentId: t, round, homeTeamId: a.id, awayTeamId: b.id, date });
    return m.id;
  }

  async function join(t: UUID, user: UUID): Promise<void> {
    await participants.add(new TournamentParticipant(t, user, new Date()));
  }

  async function standings(t: UUID) {
    const { rows } = await pg.pool.query<{
      usuario_id: UUID; puntos: number; aciertos: number; aciertos_ganador: number;
      pronosticos_evaluados: number; puesto: number; recibe_premio: boolean;
    }>(
      `SELECT usuario_id, puntos, aciertos, aciertos_ganador, pronosticos_evaluados, puesto, recibe_premio
       FROM posiciones WHERE torneo_id = $1`,
      [t],
    );
    return new Map(rows.map((r) => [r.usuario_id, r]));
  }

  beforeAll(async () => {
    admin = await pg.user('Admin', 'Pron', 'ADMIN');
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  it('D11: al sumarse, el participante tiene su fila de posiciones en cero y puesto', async () => {
    const t = await pg.tournament(admin);
    const [a, b] = [await pg.user('Ana', 'J', 'JUGADOR'), await pg.user('Beto', 'J', 'JUGADOR')];
    await join(t, a);
    await join(t, b);
    const s = await standings(t);
    expect(s.get(a)).toMatchObject({ puntos: 0, aciertos: 0, puesto: 1 });
    expect(s.get(b)).toMatchObject({ puntos: 0, puesto: 1 });
  });

  it('upsert: crea, edita sin cambiar created_at, mismo valor no escribe; primer pronóstico desempata', async () => {
    const t = await pg.tournament(admin);
    const [a, b] = [await pg.user('Ana', 'J', 'JUGADOR'), await pg.user('Beto', 'J', 'JUGADOR')];
    await join(t, a);
    await join(t, b);
    const m = await newMatch(t, 1);

    const first = await upsert.execute(as(a), t, m, { home: 1, away: 0 });
    expect(first).toMatchObject({ created: true, home: 1, away: 0, points: null });
    const before = (await pg.pool.query('SELECT created_at, updated_at FROM pronosticos WHERE id = $1', [first.id])).rows[0];

    const same = await upsert.execute(as(a), t, m, { home: 1, away: 0 });
    expect(same.created).toBe(false);
    const afterSame = (await pg.pool.query('SELECT created_at, updated_at FROM pronosticos WHERE id = $1', [first.id])).rows[0];
    expect(afterSame).toEqual(before);

    const edited = await upsert.execute(as(a), t, m, { home: 2, away: 2 });
    expect(edited).toMatchObject({ id: first.id, created: false, home: 2, away: 2 });
    const afterEdit = (await pg.pool.query('SELECT created_at FROM pronosticos WHERE id = $1', [first.id])).rows[0];
    expect(afterEdit.created_at).toEqual(before.created_at);

    // Sin partidos jugados no se recalculan puestos (todos en 0): siguen empatados.
    let s = await standings(t);
    expect(s.get(a)?.puesto).toBe(1);
    expect(s.get(b)?.puesto).toBe(1);

    // Con un partido jugado, quien pronosticó antes queda adelante (tercer criterio).
    const played = await newMatch(t, 2);
    await record.execute(org(), t, played, { home: 5, away: 5 });
    s = await standings(t);
    expect(s.get(a)?.puesto).toBe(1);
    expect(s.get(b)?.puesto).toBe(2);
  });

  it('resultado de un partido sin fecha: 409 mientras los pronósticos siguen abiertos', async () => {
    const t = await pg.tournament(admin);
    const m = await newMatch(t, 1);
    await expect(realRecord.execute(org(), t, m, { home: 1, away: 0 })).rejects.toBeInstanceOf(ResultNotAllowedError);

    const future = await pg.tournament(admin, { deadline: new Date(Date.now() + 3_600_000) });
    const m2 = await newMatch(future, 1);
    await expect(realRecord.execute(org(), future, m2, { home: 1, away: 0 })).rejects.toBeInstanceOf(ResultNotAllowedError);

    const closed = await pg.tournament(admin, { deadline: new Date(Date.now() - 60_000) });
    const m3 = await newMatch(closed, 1);
    await expect(realRecord.execute(org(), closed, m3, { home: 1, away: 0 })).resolves.toMatchObject({
      match: { status: 'jugado' },
    });
    const { rows } = await pg.pool.query('SELECT estado FROM partidos WHERE id = $1', [m]);
    expect(rows[0].estado).toBe('pendiente');
  });

  it('plazo: partido empezado, fecha límite del torneo vencida o partido jugado = 409', async () => {
    const t = await pg.tournament(admin);
    const a = await pg.user('Ana', 'J', 'JUGADOR');
    await join(t, a);
    const started = await newMatch(t, 1, new Date(Date.now() - 60_000));
    await expect(upsert.execute(as(a), t, started, { home: 1, away: 0 })).rejects.toBeInstanceOf(PredictionClosedError);

    const t2 = await pg.tournament(admin, { deadline: new Date(Date.now() - 60_000) });
    await join(t2, a);
    const future = await newMatch(t2, 1, new Date(Date.now() + 3_600_000));
    await expect(upsert.execute(as(a), t2, future, { home: 1, away: 0 })).rejects.toBeInstanceOf(PredictionClosedError);

    const noDate = await newMatch(t, 2);
    await record.execute(org(), t, noDate, { home: 0, away: 0 });
    await expect(upsert.execute(as(a), t, noDate, { home: 1, away: 0 })).rejects.toBeInstanceOf(PredictionClosedError);
  });

  it('IDOR: un partido de otro torneo es 404; un no participante es 403', async () => {
    const t = await pg.tournament(admin);
    const other = await pg.tournament(admin);
    const a = await pg.user('Ana', 'J', 'JUGADOR');
    const outsider = await pg.user('Otro', 'J', 'JUGADOR');
    await join(t, a);
    const foreign = await newMatch(other, 1);
    await expect(upsert.execute(as(a), t, foreign, { home: 1, away: 0 })).rejects.toBeInstanceOf(MatchNotFoundError);
    const own = await newMatch(t, 1);
    await expect(upsert.execute(as(outsider), t, own, { home: 1, away: 0 })).rejects.toBeInstanceOf(
      NotTournamentParticipantError,
    );
    await expect(record.execute(org(), t, foreign, { home: 1, away: 0 })).rejects.toBeInstanceOf(MatchNotFoundError);
  });

  it('bulk todo o nada: con un partido cerrado no se guarda ninguno', async () => {
    const t = await pg.tournament(admin);
    const a = await pg.user('Ana', 'J', 'JUGADOR');
    await join(t, a);
    const open = await newMatch(t, 1);
    const closed = await newMatch(t, 2, new Date(Date.now() - 60_000));
    await expect(
      bulk.execute(as(a), t, [
        { matchId: open, home: 1, away: 0 },
        { matchId: closed, home: 1, away: 0 },
      ]),
    ).rejects.toMatchObject({ details: [{ partidoId: closed, motivo: 'cerrado' }] });
    const { rows } = await pg.pool.query('SELECT 1 FROM pronosticos WHERE usuario_id = $1', [a]);
    expect(rows).toHaveLength(0);
    await expect(bulk.execute(as(a), t, [{ matchId: open, home: 3, away: 1 }])).resolves.toHaveLength(1);
    const items = await mine.execute(as(a), t, null);
    expect(items.map((i) => [i.match.id, i.prediction?.home ?? null, i.closed])).toEqual([
      [open, 3, false],
      [closed, null, true],
    ]);
  });

  it('resultado: puntos, posiciones con desempate, premio con empate en el corte y corrección', async () => {
    const t = await pg.tournament(admin, { exact: 3, winner: 1, prizePlaces: 2 });
    const [a, b, c, d] = await Promise.all(['A', 'B', 'C', 'D'].map((n) => pg.user(n, 'J', 'JUGADOR')));
    for (const u of [a, b, c, d]) await join(t, u);
    const m1 = await newMatch(t, 1);
    await upsert.execute(as(a), t, m1, { home: 2, away: 1 }); // exacto
    await upsert.execute(as(b), t, m1, { home: 1, away: 0 }); // ganador
    await upsert.execute(as(c), t, m1, { home: 1, away: 0 }); // ganador (cargó después que b)
    await upsert.execute(as(d), t, m1, { home: 0, away: 3 }); // falla

    // D5: no se carga antes del inicio.
    const future = await newMatch(t, 2, new Date(Date.now() + 3_600_000));
    await expect(record.execute(org(), t, future, { home: 1, away: 0 })).rejects.toBeInstanceOf(ResultNotAllowedError);

    const res = await record.execute(org(), t, m1, { home: 2, away: 1 });
    expect(res).toMatchObject({ evaluatedPredictions: 4, correction: false });
    const audit = (await pg.pool.query('SELECT resultado_cargado_por, resultado_cargado_en FROM partidos WHERE id = $1', [m1])).rows[0];
    expect(audit.resultado_cargado_por).toBe(admin);
    expect(audit.resultado_cargado_en).toBeInstanceOf(Date);
    const pts = (await pg.pool.query('SELECT usuario_id, puntos_obtenidos FROM pronosticos WHERE partido_id = $1', [m1])).rows;
    expect(new Map(pts.map((r) => [r.usuario_id, r.puntos_obtenidos]))).toEqual(new Map([[a, 3], [b, 1], [c, 1], [d, 0]]));

    let s = await standings(t);
    expect(s.get(a)).toMatchObject({ puntos: 3, aciertos: 1, aciertos_ganador: 1, pronosticos_evaluados: 1, puesto: 1, recibe_premio: true });
    expect(s.get(b)).toMatchObject({ puntos: 1, puesto: 2, recibe_premio: true });
    expect(s.get(c)).toMatchObject({ puntos: 1, puesto: 3, recibe_premio: false }); // b cargó antes
    expect(s.get(d)).toMatchObject({ puntos: 0, puesto: 4 });

    // Mismo marcador: idempotente.
    await expect(record.execute(org(), t, m1, { home: 2, away: 1 })).resolves.toMatchObject({
      updatedStandings: 0,
      correction: false,
    });

    // Corrección: 1-0 -> b y c pasan a exacto (3), a baja a ganador (1).
    const corrected = await record.execute(org(), t, m1, { home: 1, away: 0 });
    expect(corrected.correction).toBe(true);
    s = await standings(t);
    expect(s.get(b)).toMatchObject({ puntos: 3, puesto: 1 });
    expect(s.get(c)).toMatchObject({ puntos: 3, puesto: 2 });
    expect(s.get(a)).toMatchObject({ puntos: 1, aciertos: 0, puesto: 3, recibe_premio: false });

    // Empate total en el corte: todos los empatados reciben premio.
    await pg.pool.query('UPDATE pronosticos SET created_at = $2 WHERE usuario_id = ANY($1::uuid[])', [
      [b, c],
      new Date('2026-01-01T00:00:00Z'),
    ]);
    await record.execute(org(), t, m1, { home: 2, away: 1 });
    await record.execute(org(), t, m1, { home: 1, away: 0 });
    s = await standings(t);
    expect([s.get(b)?.puesto, s.get(c)?.puesto]).toEqual([1, 1]);
    expect(s.get(a)?.puesto).toBe(3);
    // puestos_con_premio = 2: los dos empatados en el 1 reciben premio y el 3 no.
    expect([s.get(b)?.recibe_premio, s.get(c)?.recibe_premio, s.get(a)?.recibe_premio]).toEqual([true, true, false]);
  });

  it('D8: con partidos jugados no se cambian los premios (revalidado bajo lock en el repositorio)', async () => {
    const t = await pg.tournament(admin, { prizePlaces: 1 });
    const a = await pg.user('Ana', 'J', 'JUGADOR');
    await join(t, a);
    const m = await newMatch(t, 1);
    const tournament = await tournaments.findById(t);
    await tournaments.update(tournament!.with({ prizePlaces: 2 }), null);
    expect((await standings(t)).get(a)?.recibe_premio).toBe(true);
    await record.execute(org(), t, m, { home: 1, away: 0 });
    const current = await tournaments.findById(t);
    await expect(tournaments.update(current!.with({ prizePlaces: 3 }), null)).rejects.toBeInstanceOf(TournamentLockedError);
  });

  it('concurrencia: resultados en paralelo del mismo torneo quedan consistentes', async () => {
    const t = await pg.tournament(admin);
    const users = await Promise.all(['A', 'B', 'C'].map((n) => pg.user(n, 'J', 'JUGADOR')));
    for (const u of users) await join(t, u);
    const matches = [await newMatch(t, 1), await newMatch(t, 2), await newMatch(t, 3)];
    for (const m of matches) {
      for (const [i, u] of users.entries()) await upsert.execute(as(u), t, m, { home: i, away: 0 });
    }
    await Promise.all(matches.map((m) => record.execute(org(), t, m, { home: 1, away: 0 })));
    const s = await standings(t);
    // A (0-0) falla; B (1-0) exacto x3; C (2-0) ganador x3.
    expect(s.get(users[1])).toMatchObject({ puntos: 9, aciertos: 3, puesto: 1 });
    expect(s.get(users[2])).toMatchObject({ puntos: 3, aciertos: 0, puesto: 2 });
    expect(s.get(users[0])).toMatchObject({ puntos: 0, puesto: 3 });
  });

  it('concurrencia: un pronóstico contra la carga del resultado nunca queda sin puntuar', async () => {
    // El resultado solo se admite con los pronósticos cerrados (partido empezado), así que la
    // carrera es en el borde: el pronóstico tiene que ser rechazado o quedar puntuado.
    for (let i = 0; i < 5; i++) {
      const t = await pg.tournament(admin);
      const a = await pg.user('Ana', 'J', 'JUGADOR');
      await join(t, a);
      const m = await newMatch(t, 1);
      const [pred] = await Promise.allSettled([
        upsert.execute(as(a), t, m, { home: 1, away: 0 }),
        record.execute(org(), t, m, { home: 1, away: 0 }),
      ]);
      const { rows } = await pg.pool.query('SELECT puntos_obtenidos FROM pronosticos WHERE partido_id = $1', [m]);
      if (pred.status === 'fulfilled') {
        // Entró antes del resultado: quedó puntuado.
        expect(rows).toEqual([{ puntos_obtenidos: 3 }]);
      } else {
        // Llegó después: rechazado por cerrado, y no se guardó nada.
        expect(pred.reason).toBeInstanceOf(PredictionClosedError);
        expect(rows).toEqual([]);
      }
    }
  });

  it('rollback total: si falla el puntaje, el partido sigue pendiente y nada cambia', async () => {
    const t = await pg.tournament(admin);
    const a = await pg.user('Ana', 'J', 'JUGADOR');
    await join(t, a);
    const m = await newMatch(t, 1);
    await upsert.execute(as(a), t, m, { home: 1, away: 0 });
    // Sin rol JUGADOR el trigger de pronósticos rechaza actualizar sus puntos.
    await pg.pool.query(
      `DELETE FROM usuario_roles WHERE usuario_id = $1 AND rol_id = (SELECT id FROM roles WHERE nombre = 'JUGADOR')`,
      [a],
    );
    await expect(record.execute(org(), t, m, { home: 1, away: 0 })).rejects.toThrow();
    const { rows } = await pg.pool.query('SELECT estado, marcador_local, resultado_cargado_por FROM partidos WHERE id = $1', [m]);
    expect(rows[0]).toEqual({ estado: 'pendiente', marcador_local: null, resultado_cargado_por: null });
  });
});
