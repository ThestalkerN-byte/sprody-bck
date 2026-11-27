import { randomUUID, type UUID } from 'crypto';
import { readFileSync } from 'fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ParticipantExpelledError,
  TournamentAlreadyFinishedError,
  TournamentFinishedError,
} from '../src/application/tournaments/errors.js';
import { AddTournamentTeam } from '../src/application/tournaments/add-tournament-team.js';
import { AssignSupervisor } from '../src/application/tournaments/assign-supervisor.js';
import { CreateMatch } from '../src/application/tournaments/create-match.js';
import { DeleteMatch } from '../src/application/tournaments/delete-match.js';
import { FinishTournament } from '../src/application/tournaments/finish-tournament.js';
import { GenerateInvitationLink } from '../src/application/tournaments/generate-invitation-link.js';
import { JoinTournament } from '../src/application/tournaments/join-tournament.js';
import { RecordMatchResult } from '../src/application/tournaments/record-match-result.js';
import { LeaveTournament, RemoveParticipant } from '../src/application/tournaments/remove-participant.js';
import { RemoveSupervisor } from '../src/application/tournaments/remove-supervisor.js';
import { RemoveTournamentTeam } from '../src/application/tournaments/remove-tournament-team.js';
import { ResolveJoinRequest } from '../src/application/tournaments/resolve-join-request.js';
import { UpdateMatch } from '../src/application/tournaments/update-match.js';
import { UpdateTournament } from '../src/application/tournaments/update-tournament.js';
import { UpsertPrediction } from '../src/application/tournaments/upsert-prediction.js';
import { UpsertPredictionsBulk } from '../src/application/tournaments/upsert-predictions-bulk.js';
import { TournamentJoinRequest } from '../src/domain/tournament-join-request/tournamentJoinRequest.js';
import { PgFixtureRepository } from '../src/infrastructure/persistence/pg-fixture.repository.js';
import { PgJoinRequestRepository } from '../src/infrastructure/persistence/pg-join-request.repository.js';
import { PgMatchResultRepository } from '../src/infrastructure/persistence/pg-match-result.repository.js';
import { PgPredictionRepository } from '../src/infrastructure/persistence/pg-prediction.repository.js';
import { PgTournamentCatalog } from '../src/infrastructure/persistence/pg-tournament-catalog.repository.js';
import { PgTournamentParticipantRepository } from '../src/infrastructure/persistence/pg-tournament-participant.repository.js';
import { PgTournamentRepository } from '../src/infrastructure/persistence/pg-tournament.repository.js';
import { PgTournamentSupervisorRepository } from '../src/infrastructure/persistence/pg-tournament-supervisor.repository.js';
import { PgUserRepository } from '../src/infrastructure/persistence/pg-user.repository.js';
import { TournamentParticipant } from '../src/domain/tournament-participant/tournamentParticipant.js';
import { PgTestDb, withKickoff } from './support/pg-test-db.js';

/**
 * Hallazgos de la revisión de seguridad de participantes: todo camino de escritura respeta el
 * torneo finalizado, la baja es una expulsión y una finalización en paralelo no deja solicitudes
 * pendientes.
 */
const url = process.env.TEST_DATABASE_URL;
const clock = { now: () => new Date() };

/**
 * Casos de uso que no escriben sobre un torneo existente. Todo otro caso de uso registrado en
 * torneos.module.ts tiene que estar en la tabla de escrituras de abajo: si se agrega uno nuevo y
 * no se lo suma, este test falla.
 */
const NOT_A_WRITE_ON_EXISTING_TOURNAMENT = new Set([
  'CreateTournament', // crea un torneo nuevo: no hay torneo finalizado sobre el que escribir
  'ResolveInvitationLink', // solo lectura
]);

function writeUseCasesInModule(): string[] {
  const source = readFileSync(new URL('../src/torneos/torneos.module.ts', import.meta.url), 'utf8');
  const names = [...source.matchAll(/import \{([^}]+)\} from '\.\.\/application\/tournaments\//g)]
    .flatMap((m) => m[1].split(','))
    .map((n) => n.trim())
    .filter((n) => n.length > 0 && !n.startsWith('type '));
  return [...new Set(names)]
    .filter((n) => !n.startsWith('List') && !NOT_A_WRITE_ON_EXISTING_TOURNAMENT.has(n))
    .sort();
}

describe.skipIf(!url)('Revisión de participantes contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const db = pg.db as never;
  const tournaments = new PgTournamentRepository(db);
  const supervisors = new PgTournamentSupervisorRepository(db);
  const participants = new PgTournamentParticipantRepository(db);
  const fixture = new PgFixtureRepository(db);
  const requests = new PgJoinRequestRepository(db);
  const predictions = new PgPredictionRepository(db);
  const users = new PgUserRepository(db);
  const rawRecord = new RecordMatchResult(tournaments, supervisors, new PgMatchResultRepository(db));
  const record = withKickoff(pg, rawRecord);
  const upsert = new UpsertPrediction(tournaments, supervisors, participants, predictions);
  const remove = new RemoveParticipant(tournaments, participants);
  const leave = new LeaveTournament(tournaments, participants);
  const finish = new FinishTournament(tournaments);
  const joinUseCase = new JoinTournament(tournaments, participants, requests, clock as never);
  const resolve = new ResolveJoinRequest(tournaments, supervisors, requests, clock as never);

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

  async function setPrivate(t: UUID): Promise<void> {
    await pg.pool.query(`UPDATE torneos SET visibilidad = 'privado' WHERE id = $1`, [t]);
  }

  /** Foto de todas las filas del torneo, para verificar que un intento rechazado no cambió nada. */
  async function snapshot(t: UUID): Promise<unknown> {
    const { rows } = await pg.pool.query(
      `SELECT json_build_object(
         'torneo', (SELECT row_to_json(x) FROM torneos x WHERE x.id = $1),
         'participantes', (SELECT json_agg(x ORDER BY x.usuario_id) FROM torneo_participantes x WHERE x.torneo_id = $1),
         'supervisores', (SELECT json_agg(x ORDER BY x.usuario_id) FROM torneo_supervisores x WHERE x.torneo_id = $1),
         'solicitudes', (SELECT json_agg(x ORDER BY x.id) FROM torneo_solicitudes x WHERE x.torneo_id = $1),
         'expulsiones', (SELECT json_agg(x ORDER BY x.usuario_id) FROM torneo_expulsiones x WHERE x.torneo_id = $1),
         'equipos', (SELECT json_agg(x ORDER BY x.id) FROM torneo_equipos x WHERE x.torneo_id = $1),
         'rondas', (SELECT json_agg(x ORDER BY x.numero) FROM rondas x WHERE x.torneo_id = $1),
         'partidos', (SELECT json_agg(p ORDER BY p.id) FROM partidos p JOIN rondas r ON r.id = p.ronda_id WHERE r.torneo_id = $1),
         'pronosticos', (SELECT json_agg(pr ORDER BY pr.id) FROM pronosticos pr JOIN partidos p ON p.id = pr.partido_id
                         JOIN rondas r ON r.id = p.ronda_id WHERE r.torneo_id = $1),
         'posiciones', (SELECT json_agg(x ORDER BY x.usuario_id) FROM posiciones x WHERE x.torneo_id = $1)
       ) AS s`,
      [t],
    );
    return rows[0].s;
  }

  beforeAll(async () => {
    admin = await pg.user('Admin', 'Revision', 'ADMIN');
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  it('con el torneo finalizado, cada caso de uso de escritura del módulo responde 409 y no cambia ninguna fila', async () => {
    const t = await pg.tournament(admin, { prizePlaces: 1 });
    const [a, b, pend, sup, nuevoSup] = await Promise.all([
      pg.user('Ana', 'Fin', 'JUGADOR'),
      pg.user('Beto', 'Fin', 'JUGADOR'),
      pg.user('Pedro', 'Pendiente', 'JUGADOR'),
      pg.user('Sofi', 'Sup', 'SUPERVISOR'),
      pg.user('Nico', 'Sup', 'JUGADOR'),
    ]);
    await setPrivate(t); // GenerateInvitationLink y la solicitud de ingreso exigen un torneo privado
    await join(t, a);
    await pg.pool.query('INSERT INTO torneo_supervisores (torneo_id, usuario_id) VALUES ($1, $2)', [t, sup]);
    const m = await newMatch(t, 1);
    // Equipo sin partidos: quitarlo solo lo frena el torneo finalizado.
    const libre = await fixture.addTeam(t, 'Equipo libre');
    await upsert.execute(as(a), t, m, { home: 1, away: 0 });
    await record.execute(org(), t, m, { home: 1, away: 0 });
    const request = await requests.insert(
      new TournamentJoinRequest(randomUUID() as UUID, t, pend, 'pendiente', new Date(), null, null),
    );
    await finish.execute(org(), t);

    const tokens = { createOpaqueToken: () => ({ token: 'nuevo-token', hash: 'h' }) };
    const catalog = new PgTournamentCatalog(db);
    const writes: Record<string, () => Promise<unknown>> = {
      UpdateTournament: () => new UpdateTournament(tournaments, catalog, clock as never).execute(org(), t, { name: 'Otro' } as never),
      GenerateInvitationLink: () => new GenerateInvitationLink(tournaments, tokens as never).execute(org(), t),
      JoinTournament: () => joinUseCase.execute({ userId: b, tournamentId: t }),
      ResolveJoinRequest: () => resolve.execute(org(), request.id, 'aceptada'),
      AssignSupervisor: () =>
        new AssignSupervisor(tournaments, supervisors, users, clock as never).execute(org(), t, nuevoSup),
      RemoveSupervisor: () => new RemoveSupervisor(tournaments, supervisors).execute(org(), t, sup),
      RemoveParticipant: () => remove.execute(org(), t, a),
      LeaveTournament: () => leave.execute(as(a), t),
      FinishTournament: () => finish.execute(org(), t),
      AddTournamentTeam: () => new AddTournamentTeam(tournaments, supervisors, fixture).execute(org(), t, 'Equipo nuevo'),
      RemoveTournamentTeam: () =>
        new RemoveTournamentTeam(tournaments, supervisors, fixture).execute(org(), t, libre.id),
      CreateMatch: () =>
        new CreateMatch(tournaments, supervisors, fixture).execute(org(), t, {
          round: 2,
          homeTeamId: m,
          awayTeamId: m,
          date: null,
        } as never),
      UpdateMatch: () => new UpdateMatch(tournaments, supervisors, fixture).execute(org(), t, m, { date: null } as never),
      DeleteMatch: () =>
        new DeleteMatch(tournaments, supervisors, fixture, { record: () => undefined }).execute(org(), t, m, true),
      UpsertPrediction: () => upsert.execute(as(a), t, m, { home: 3, away: 3 }),
      UpsertPredictionsBulk: () =>
        new UpsertPredictionsBulk(tournaments, participants, predictions).execute(as(a), t, [
          { matchId: m, home: 3, away: 3 },
        ]),
      RecordMatchResult: () => rawRecord.execute(org(), t, m, { home: 2, away: 0 }),
    };

    // Un caso de uso de escritura nuevo en el módulo que no esté en la tabla hace fallar el test.
    expect(Object.keys(writes).sort()).toEqual(writeUseCasesInModule());

    const before = await snapshot(t);
    for (const [name, attempt] of Object.entries(writes)) {
      const expected = name === 'FinishTournament' ? TournamentAlreadyFinishedError : TournamentFinishedError;
      await expect(attempt(), name).rejects.toBeInstanceOf(expected);
    }
    // El repositorio también rechaza bajo el lock, aunque se saltee el chequeo del caso de uso.
    await expect(supervisors.remove(t, sup)).rejects.toBeInstanceOf(TournamentFinishedError);
    await expect(tournaments.setInvitationToken(t, 'otro')).rejects.toBeInstanceOf(TournamentFinishedError);
    await expect(fixture.removeTeam(t, libre.id)).rejects.toBeInstanceOf(TournamentFinishedError);
    await expect(
      fixture.deleteMatch({ tournamentId: t, matchId: m, deletePredictions: true }, () => undefined),
    ).rejects.toBeInstanceOf(TournamentFinishedError);
    await expect(
      requests.insert(new TournamentJoinRequest(randomUUID() as UUID, t, b, 'pendiente', new Date(), null, null)),
    ).rejects.toBeInstanceOf(TournamentFinishedError);
    expect(await snapshot(t)).toEqual(before);
    // El rol SUPERVISOR no se otorgó al intentar asignarlo.
    const roles = await pg.pool.query(
      `SELECT 1 FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id = $1 AND r.nombre = 'SUPERVISOR'`,
      [nuevoSup],
    );
    expect(roles.rows).toHaveLength(0);
  });

  it('finalizar rechaza las solicitudes pendientes en la misma transacción, resueltas por quien finaliza', async () => {
    const t = await pg.tournament(admin);
    await setPrivate(t);
    const [p1, p2] = await Promise.all([pg.user('Pepe', 'Solicitud', 'JUGADOR'), pg.user('Paula', 'Solicitud', 'JUGADOR')]);
    await joinUseCase.execute({ userId: p1, tournamentId: t });
    await joinUseCase.execute({ userId: p2, tournamentId: t });

    await finish.execute(org(), t);

    const { rows } = await pg.pool.query(
      'SELECT estado, resuelta_por, resuelta_en FROM torneo_solicitudes WHERE torneo_id = $1',
      [t],
    );
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.estado).toBe('rechazada');
      expect(r.resuelta_por).toBe(admin);
      expect(r.resuelta_en).not.toBeNull();
    }
  });

  it('una solicitud y una finalización en paralelo nunca dejan una solicitud pendiente en un torneo cerrado', async () => {
    for (let i = 0; i < 5; i += 1) {
      const t = await pg.tournament(admin);
      await setPrivate(t);
      const u = await pg.user('Carrera', `Solicitud ${i}`, 'JUGADOR');
      await Promise.allSettled([joinUseCase.execute({ userId: u, tournamentId: t }), finish.execute(org(), t)]);
      const { rows } = await pg.pool.query(
        `SELECT 1 FROM torneo_solicitudes s JOIN torneos x ON x.id = s.torneo_id
         WHERE s.torneo_id = $1 AND s.estado = 'pendiente' AND x.estado = 'finalizado'`,
        [t],
      );
      expect(rows).toHaveLength(0);
    }
  });

  it('la baja es una expulsión: no puede volver por alta directa, por solicitud ni por aceptación', async () => {
    const pub = await pg.tournament(admin);
    const priv = await pg.tournament(admin);
    await setPrivate(priv);
    const u = await pg.user('Expulsado', 'Baja', 'JUGADOR');

    // Torneo público: alta directa.
    await join(pub, u);
    await remove.execute(org(), pub, u);
    await expect(joinUseCase.execute({ userId: u, tournamentId: pub })).rejects.toBeInstanceOf(ParticipantExpelledError);
    await expect(join(pub, u)).rejects.toBeInstanceOf(ParticipantExpelledError);
    const { rows } = await pg.pool.query(
      'SELECT expulsado_por FROM torneo_expulsiones WHERE torneo_id = $1 AND usuario_id = $2',
      [pub, u],
    );
    expect(rows).toEqual([{ expulsado_por: admin }]);

    // Torneo privado: una solicitud pendiente de antes de la baja no puede aceptarse, y no puede
    // pedir de nuevo.
    const pending = await joinUseCase.execute({ userId: u, tournamentId: priv });
    await pg.pool.query('INSERT INTO torneo_participantes (torneo_id, usuario_id) VALUES ($1, $2)', [priv, u]);
    await remove.execute(org(), priv, u);
    if (pending.outcome !== 'requested') throw new Error('se esperaba una solicitud');
    await expect(resolve.execute(org(), pending.request.id, 'aceptada')).rejects.toBeInstanceOf(ParticipantExpelledError);
    // Rechazarla sí se puede.
    await resolve.execute(org(), pending.request.id, 'rechazada');
    await expect(joinUseCase.execute({ userId: u, tournamentId: priv })).rejects.toBeInstanceOf(ParticipantExpelledError);
    expect(await participants.exists(priv, u)).toBe(false);
  });

  it('abandonar por cuenta propia no expulsa: puede volver a unirse', async () => {
    const t = await pg.tournament(admin);
    const u = await pg.user('Vuelve', 'Abandono', 'JUGADOR');
    await join(t, u);
    await leave.execute(as(u), t);
    await joinUseCase.execute({ userId: u, tournamentId: t });
    expect(await participants.exists(t, u)).toBe(true);
    const { rows } = await pg.pool.query('SELECT 1 FROM torneo_expulsiones WHERE torneo_id = $1', [t]);
    expect(rows).toHaveLength(0);
  });
});
