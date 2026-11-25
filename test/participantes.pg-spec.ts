import { type UUID } from 'crypto';
import { readFileSync } from 'fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CannotLeaveStartedTournamentError,
  CannotRemoveOrganizerError,
  NotAllowedToManageTournamentError,
  NotTournamentOrganizerError,
  ParticipantExpelledError,
  ParticipantNotFoundError,
  TournamentAlreadyFinishedError,
  TournamentFinishedError,
  TournamentHasPendingMatchesError,
} from '../src/application/tournaments/errors.js';
import { AddTournamentTeam } from '../src/application/tournaments/add-tournament-team.js';
import { CreateMatch } from '../src/application/tournaments/create-match.js';
import { FinishTournament } from '../src/application/tournaments/finish-tournament.js';
import { JoinTournament } from '../src/application/tournaments/join-tournament.js';
import { ListParticipants } from '../src/application/tournaments/list-participants.js';
import { RecordMatchResult } from '../src/application/tournaments/record-match-result.js';
import { LeaveTournament, RemoveParticipant } from '../src/application/tournaments/remove-participant.js';
import { UpdateMatch } from '../src/application/tournaments/update-match.js';
import { UpdateTournament } from '../src/application/tournaments/update-tournament.js';
import { UpsertPrediction } from '../src/application/tournaments/upsert-prediction.js';
import { TournamentParticipant } from '../src/domain/tournament-participant/tournamentParticipant.js';
import { PgFixtureRepository } from '../src/infrastructure/persistence/pg-fixture.repository.js';
import { PgJoinRequestRepository } from '../src/infrastructure/persistence/pg-join-request.repository.js';
import { PgMatchResultRepository } from '../src/infrastructure/persistence/pg-match-result.repository.js';
import { PgParticipantListingRepository } from '../src/infrastructure/persistence/pg-participant-listing.repository.js';
import { PgPredictionRepository } from '../src/infrastructure/persistence/pg-prediction.repository.js';
import { PgStandingRepository } from '../src/infrastructure/persistence/pg-standing.repository.js';
import { PgTournamentCatalog } from '../src/infrastructure/persistence/pg-tournament-catalog.repository.js';
import { PgTournamentParticipantRepository } from '../src/infrastructure/persistence/pg-tournament-participant.repository.js';
import { PgTournamentRepository } from '../src/infrastructure/persistence/pg-tournament.repository.js';
import { PgTournamentSupervisorRepository } from '../src/infrastructure/persistence/pg-tournament-supervisor.repository.js';
import { LIVE_RANKING_SQL } from './support/live-ranking.js';
import { PgTestDb, withKickoff } from './support/pg-test-db.js';

/** Participantes confirmados, bajas, abandono y cierre del torneo (openspec/changes/participantes-torneo). */
const url = process.env.TEST_DATABASE_URL;
const MIGRATION = readFileSync(
  new URL('../database/migrations/2026-11-25-participantes.sql', import.meta.url),
  'utf8',
);
const clock = { now: () => new Date() };

describe.skipIf(!url)('Participantes contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const db = pg.db as never;
  const tournaments = new PgTournamentRepository(db);
  const supervisors = new PgTournamentSupervisorRepository(db);
  const participants = new PgTournamentParticipantRepository(db);
  const fixture = new PgFixtureRepository(db);
  const standings = new PgStandingRepository(db);
  const listing = new PgParticipantListingRepository(db);
  const requests = new PgJoinRequestRepository(db);
  const upsert = new UpsertPrediction(tournaments, supervisors, participants, new PgPredictionRepository(db));
  const rawRecord = new RecordMatchResult(tournaments, supervisors, new PgMatchResultRepository(db));
  const record = withKickoff(pg, rawRecord);
  const list = new ListParticipants(tournaments, supervisors, listing);
  const remove = new RemoveParticipant(tournaments, participants);
  const leave = new LeaveTournament(tournaments, participants);
  const finish = new FinishTournament(tournaments);
  const joinUseCase = new JoinTournament(tournaments, participants, requests, clock as never);

  let admin: UUID;
  const org = () => ({ userId: admin, roles: ['ADMIN'] });
  const as = (userId: UUID, ...roles: string[]) => ({ userId, roles: roles.length ? roles : ['JUGADOR'] });
  const join = (t: UUID, u: UUID, at = new Date()) => participants.add(new TournamentParticipant(t, u, at));

  async function newMatch(t: UUID, round: number): Promise<UUID> {
    const [a, b] = await Promise.all([
      fixture.addTeam(t, `L ${Math.random()}`),
      fixture.addTeam(t, `V ${Math.random()}`),
    ]);
    return (await fixture.createMatch({ tournamentId: t, round, homeTeamId: a.id, awayTeamId: b.id, date: null })).id;
  }

  async function compareWithLive(t: UUID): Promise<void> {
    const live = (await pg.pool.query(LIVE_RANKING_SQL, [t, null, null, 1000, 0])).rows.map((r) => ({
      position: Number(r.posicion),
      user: r.id as string,
      points: Number(r.puntos),
    }));
    const page = await standings.rank(t, {}, { page: 1, limit: 1000 });
    const stored = page.items.map((r) => ({ position: r.position, user: r.user.id as string, points: r.points }));
    const byUser = (x: { user: string }, y: { user: string }) => x.user.localeCompare(y.user);
    expect(stored.sort(byUser)).toEqual(live.sort(byUser));
  }

  async function prizes(t: UUID): Promise<Record<string, [number, boolean]>> {
    const { rows } = await pg.pool.query(
      'SELECT usuario_id, puesto, recibe_premio FROM posiciones WHERE torneo_id = $1',
      [t],
    );
    return Object.fromEntries(rows.map((r) => [r.usuario_id, [Number(r.puesto), r.recibe_premio]]));
  }

  beforeAll(async () => {
    admin = await pg.user('Admin', 'Participantes', 'ADMIN');
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  it('lista del alta más reciente a la más vieja, con email, puntos y total; página fuera de rango conserva el total', async () => {
    const t = await pg.tournament(admin);
    const [a, b, c] = [
      await pg.user('Ana', 'Lista', 'JUGADOR'),
      await pg.user('Beto', 'Lista', 'JUGADOR'),
      await pg.user('Caro', 'Lista', 'JUGADOR'),
    ];
    await join(t, a, new Date('2026-01-01T00:00:00Z'));
    await join(t, b, new Date('2026-01-02T00:00:00Z'));
    await join(t, c, new Date('2026-01-03T00:00:00Z'));
    await pg.pool.query('INSERT INTO torneo_participantes (torneo_id, usuario_id) VALUES ($1, $2)', [t, admin]).catch(() => undefined);

    const page = await list.execute(org(), t, { page: 1, limit: 2 });
    expect(page.total).toBeGreaterThanOrEqual(3);
    const first = (await list.execute(org(), t, { page: 1, limit: 10 })).items.filter((r) => r.user.id !== admin);
    expect(first.map((r) => r.user.id)).toEqual([c, b, a]);
    expect(first[0].user.email).toMatch(/@test\.local$/);
    expect(first[0].points).toBe(0);

    const out = await list.execute(org(), t, { page: 50, limit: 10 });
    expect(out.items).toEqual([]);
    expect(out.total).toBe(page.total);
  });

  it('busca por parte del nombre, apellido o email, escapando % y _', async () => {
    const t = await pg.tournament(admin);
    const ana = await pg.user('Anabel', 'Busqueda', 'JUGADOR');
    const raro = await pg.user('Con_Guion', 'Busqueda', 'JUGADOR');
    await join(t, ana);
    await join(t, raro);
    const { rows } = await pg.pool.query('SELECT email FROM usuarios WHERE id = $1', [ana]);
    const emailPart = (rows[0].email as string).slice(0, 8);

    expect((await list.execute(org(), t, { page: 1, limit: 10, search: 'nabe' })).items.map((r) => r.user.id)).toEqual([ana]);
    expect((await list.execute(org(), t, { page: 1, limit: 10, search: emailPart })).items.map((r) => r.user.id)).toEqual([ana]);
    expect((await list.execute(org(), t, { page: 1, limit: 10, search: 'n_G' })).items.map((r) => r.user.id)).toEqual([raro]);
    expect((await list.execute(org(), t, { page: 1, limit: 10, search: '%%%' })).items).toEqual([]);
  });

  it('solo gestores listan: un participante y un supervisor de otro torneo reciben 403', async () => {
    const t = await pg.tournament(admin);
    const other = await pg.tournament(admin);
    const jugador = await pg.user('Juan', 'Permiso', 'JUGADOR');
    const sup = await pg.user('Sofi', 'Permiso', 'SUPERVISOR');
    await join(t, jugador);
    await pg.pool.query('INSERT INTO torneo_supervisores (torneo_id, usuario_id) VALUES ($1, $2)', [other, sup]);
    await expect(list.execute(as(jugador), t, { page: 1, limit: 10 })).rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
    await expect(list.execute(as(sup, 'SUPERVISOR'), t, { page: 1, limit: 10 })).rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
    await expect(list.execute(as(sup, 'SUPERVISOR'), other, { page: 1, limit: 10 })).resolves.toBeDefined();
  });

  it('la baja borra su fila de posiciones, recalcula puestos y premios, conserva pronósticos y coincide con el oráculo', async () => {
    const t = await pg.tournament(admin, { exact: 3, winner: 1, prizePlaces: 1 });
    const [a, b, c] = [
      await pg.user('Ana', 'Baja', 'JUGADOR'),
      await pg.user('Beto', 'Baja', 'JUGADOR'),
      await pg.user('Caro', 'Baja', 'JUGADOR'),
    ];
    for (const u of [a, b, c]) await join(t, u);
    const m = await newMatch(t, 1);
    await upsert.execute(as(a), t, m, { home: 2, away: 1 }); // exacto: 3
    await upsert.execute(as(b), t, m, { home: 1, away: 0 }); // ganador: 1
    await upsert.execute(as(c), t, m, { home: 0, away: 1 }); // nada: 0
    await record.execute(org(), t, m, { home: 2, away: 1 });
    expect(await prizes(t)).toEqual({ [a]: [1, true], [b]: [2, false], [c]: [3, false] });

    await remove.execute(org(), t, a);

    expect(await prizes(t)).toEqual({ [b]: [1, true], [c]: [2, false] });
    const kept = await pg.pool.query('SELECT 1 FROM pronosticos WHERE partido_id = $1 AND usuario_id = $2', [m, a]);
    expect(kept.rows).toHaveLength(1);
    await compareWithLive(t);

    // La baja es una expulsión: no puede volver a unirse.
    await expect(join(t, a)).rejects.toBeInstanceOf(ParticipantExpelledError);
    // Si se lo readmite (hoy solo a mano en la base), recupera sus puntos y su puesto.
    await pg.pool.query('DELETE FROM torneo_expulsiones WHERE torneo_id = $1 AND usuario_id = $2', [t, a]);
    await join(t, a);
    expect(await prizes(t)).toEqual({ [a]: [1, true], [b]: [2, false], [c]: [3, false] });
    await compareWithLive(t);
  });

  it('reglas de la baja: organizador 409, supervisor 403, no participante 404, segunda baja 404', async () => {
    const t = await pg.tournament(admin);
    const jugador = await pg.user('Juan', 'Reglas', 'JUGADOR');
    const sup = await pg.user('Sofi', 'Reglas', 'SUPERVISOR');
    await join(t, jugador);
    await pg.pool.query('INSERT INTO torneo_supervisores (torneo_id, usuario_id) VALUES ($1, $2)', [t, sup]);

    await expect(remove.execute(org(), t, admin)).rejects.toBeInstanceOf(CannotRemoveOrganizerError);
    await expect(remove.execute(as(sup, 'SUPERVISOR'), t, jugador)).rejects.toBeInstanceOf(NotTournamentOrganizerError);
    await expect(remove.execute(org(), t, sup)).rejects.toBeInstanceOf(ParticipantNotFoundError);
    await remove.execute({ userId: sup, roles: ['SADMIN'] }, t, jugador);
    await expect(remove.execute(org(), t, jugador)).rejects.toBeInstanceOf(ParticipantNotFoundError);
  });

  it('abandono propio: permitido antes del primer partido jugado, 409 después; el organizador no puede', async () => {
    const t = await pg.tournament(admin);
    const [a, b] = [await pg.user('Ana', 'Sale', 'JUGADOR'), await pg.user('Beto', 'Sale', 'JUGADOR')];
    await join(t, a);
    await join(t, b);
    await join(t, admin);

    await leave.execute(as(a), t);
    expect(await participants.exists(t, a)).toBe(false);
    await expect(leave.execute(as(a), t)).rejects.toBeInstanceOf(ParticipantNotFoundError);
    await expect(leave.execute(org(), t)).rejects.toBeInstanceOf(CannotRemoveOrganizerError);

    const m = await newMatch(t, 1);
    await record.execute(org(), t, m, { home: 1, away: 1 });
    await expect(leave.execute(as(b), t)).rejects.toBeInstanceOf(CannotLeaveStartedTournamentError);
    expect(await participants.exists(t, b)).toBe(true);
  });

  it('una carga de resultado y una baja en paralelo dejan los puestos iguales al oráculo', async () => {
    const t = await pg.tournament(admin, { exact: 3, winner: 1, prizePlaces: 2 });
    const users = await Promise.all(['A', 'B', 'C', 'D', 'E'].map((n) => pg.user(n, 'Carrera', 'JUGADOR')));
    for (const u of users) await join(t, u);
    const m = await newMatch(t, 1);
    for (const [i, u] of users.entries()) await upsert.execute(as(u), t, m, { home: i % 3, away: 1 });
    await pg.kickoff(m);

    const results = await Promise.allSettled([
      rawRecord.execute(org(), t, m, { home: 2, away: 1 }),
      remove.execute(org(), t, users[2]),
      remove.execute(org(), t, users[4]),
    ]);
    expect(results.filter((r) => r.status === 'rejected')).toEqual([]);
    await compareWithLive(t);
    const placed = await prizes(t);
    expect(Object.keys(placed).sort()).toEqual([users[0], users[1], users[3]].sort());
  });

  it('finalizar exige partidos jugados, es definitivo y bloquea cada camino de escritura', async () => {
    const t = await pg.tournament(admin, { prizePlaces: 1 });
    const [a, b] = [await pg.user('Ana', 'Fin', 'JUGADOR'), await pg.user('Beto', 'Fin', 'JUGADOR')];
    await join(t, a);
    const m = await newMatch(t, 1);
    await expect(finish.execute(org(), t)).rejects.toBeInstanceOf(TournamentHasPendingMatchesError);
    await upsert.execute(as(a), t, m, { home: 1, away: 0 });
    await record.execute(org(), t, m, { home: 1, away: 0 });
    await expect(finish.execute(as(a), t)).rejects.toBeInstanceOf(NotTournamentOrganizerError);

    await finish.execute(org(), t);
    expect((await tournaments.findById(t))?.status).toBe('finalizado');
    await expect(finish.execute(org(), t)).rejects.toBeInstanceOf(TournamentAlreadyFinishedError);

    const catalog = new PgTournamentCatalog(db);
    const update = new UpdateTournament(tournaments, catalog, clock as never);
    const addTeam = new AddTournamentTeam(tournaments, supervisors, fixture);
    const createMatch = new CreateMatch(tournaments, supervisors, fixture);
    const updateMatch = new UpdateMatch(tournaments, supervisors, fixture);
    const attempts: Array<[string, () => Promise<unknown>]> = [
      ['baja', () => remove.execute(org(), t, a)],
      ['abandono', () => leave.execute(as(a), t)],
      ['alta', () => joinUseCase.execute({ userId: b, tournamentId: t })],
      ['alta directa (repositorio)', () => join(t, b)],
      ['resultado', () => rawRecord.execute(org(), t, m, { home: 2, away: 0 })],
      ['edición del torneo', () => update.execute(org(), t, { name: 'Otro nombre' } as never)],
      ['equipo', () => addTeam.execute(org(), t, 'Nuevo equipo')],
      ['partido', () => createMatch.execute(org(), t, { round: 1, homeTeamId: m, awayTeamId: m, date: null } as never)],
      ['edición de partido', () => updateMatch.execute(org(), t, m, { date: null } as never)],
    ];
    for (const [name, attempt] of attempts) {
      await expect(attempt(), name).rejects.toBeInstanceOf(TournamentFinishedError);
    }
    // Pronóstico: un partido nuevo no se puede crear, así que se prueba sobre el jugado (el lock rechaza antes).
    await expect(upsert.execute(as(a), t, m, { home: 3, away: 3 })).rejects.toBeInstanceOf(TournamentFinishedError);
    expect(await participants.exists(t, b)).toBe(false);
  });

  it('la migración se puede correr dos veces', async () => {
    await pg.pool.query(MIGRATION);
    await pg.pool.query(MIGRATION);
    const { rows } = await pg.pool.query(
      `SELECT column_default FROM information_schema.columns WHERE table_name = 'torneos' AND column_name = 'estado'`,
    );
    expect(rows[0].column_default).toContain('activo');
  });
});
