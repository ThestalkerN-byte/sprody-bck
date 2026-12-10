import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { FixtureRepository } from './../src/domain/match/fixture.repository.js';
import { TournamentSupervisorRepository } from './../src/domain/tournament-join-request/tournament-supervisor.repository.js';
import { TokenIssuer } from './../src/domain/auth/token-issuer.js';
import { UserRepository } from './../src/domain/auth/user.repository.js';
import { RoleRepository } from './../src/domain/auth/role.repository.js';
import { MatchDeletionAudit } from './../src/domain/match/match-deletion-audit.js';
import { PartidosController } from './../src/torneos/partidos.controller.js';
import { ROLES_KEY } from './../src/auth/roles.decorator.js';
import {
  MatchHasPredictionsError,
  MatchNotEditableError,
  MatchNotFoundError,
  TeamHasMatchesError,
  TeamNotFoundError,
  TournamentFinishedError,
} from './../src/application/tournaments/errors.js';
import { Tournament } from './../src/domain/tournament/tournament.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

const T = '88888888-8888-4888-8888-888888888888';
const U = '22222222-2222-4222-8222-222222222222';
const A = '44444444-4444-4444-8444-444444444444';
const B = '55555555-5555-4555-8555-555555555555';
const M = '33333333-3333-4333-8333-333333333333';

function tournament(visibility: 'publico' | 'privado', status: 'activo' | 'finalizado' = 'activo') {
  return new Tournament(
    T as never, U as never, U as never, null, 'Copa', 3, 'liga', visibility,
    null, null, null, 'puntos_aciertos_fecha', 1, 'secreto', null, status,
  );
}

describe('Fixture y pronósticos (e2e)', () => {
  let app: INestApplication;
  const findById = vi.fn();
  const roundFixture = vi.fn();
  const listTeams = vi.fn();

  beforeEach(async () => {
    findById.mockReset().mockResolvedValue(tournament('publico'));
    listTeams.mockReset().mockResolvedValue([{ id: A, name: 'A' }]);
    roundFixture.mockReset().mockResolvedValue({
      round: 1,
      rounds: [{ number: 1, matches: 1, pending: 1 }, { number: 2, matches: 0, pending: 0 }],
      matches: [
        {
          id: M, round: 1, date: new Date('2099-01-01T00:00:00Z'), status: 'pendiente',
          home: { id: A, name: 'A' }, away: { id: B, name: 'B' }, homeScore: null, awayScore: null,
        },
      ],
      now: new Date('2026-11-25T00:00:00Z'),
    });
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(TournamentRepository)
      .useValue({ findById })
      .overrideProvider(FixtureRepository)
      .useValue({ roundFixture, listTeams })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    app.useGlobalFilters(new AuthErrorFilter(), new TournamentErrorFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('torneo público sin token: 200 con la jornada y el selector de fechas', async () => {
    const res = await request(app.getHttpServer()).get(`/torneos/${T}/partidos?jornada=1`).expect(200);
    expect(roundFixture).toHaveBeenCalledWith(T, 1);
    expect(res.body.meta).toEqual({
      jornada: 1,
      totalJornadas: 2,
      jornadas: [
        { numero: 1, partidos: 1, pendientes: 1 },
        { numero: 2, partidos: 0, pendientes: 0 },
      ],
    });
    expect(res.body.data[0]).toMatchObject({ id: M, pronosticosAbiertos: true, local: { nombre: 'A' } });
    expect(JSON.stringify(res.body)).not.toMatch(/secreto/);
  });

  it('torneo privado sin token: 403 en partidos y equipos', async () => {
    findById.mockResolvedValue(tournament('privado'));
    await request(app.getHttpServer()).get(`/torneos/${T}/partidos`).expect(403);
    await request(app.getHttpServer()).get(`/torneos/${T}/equipos`).expect(403);
    expect(roundFixture).not.toHaveBeenCalled();
  });

  it('jornada inválida: 400; jornada inexistente: 404', async () => {
    await request(app.getHttpServer()).get(`/torneos/${T}/partidos?jornada=0`).expect(400);
    roundFixture.mockResolvedValue(null);
    await request(app.getHttpServer()).get(`/torneos/${T}/partidos?jornada=7`).expect(404);
  });

  it('pronosticar, mis pronósticos y cargar resultado sin sesión: 401', async () => {
    await request(app.getHttpServer())
      .put(`/torneos/${T}/partidos/${M}/pronostico`)
      .send({ marcadorLocal: 1, marcadorVisitante: 0 })
      .expect(401);
    await request(app.getHttpServer())
      .put(`/torneos/${T}/pronosticos`)
      .send({ pronosticos: [{ partidoId: M, marcadorLocal: 1, marcadorVisitante: 0 }] })
      .expect(401);
    await request(app.getHttpServer()).get(`/torneos/${T}/pronosticos/mios`).expect(401);
    await request(app.getHttpServer())
      .patch(`/torneos/${T}/partidos/${M}/resultado`)
      .send({ marcadorLocal: 1, marcadorVisitante: 0 })
      .expect(401);
  });

  it('crear equipo o partido sin sesión: 401', async () => {
    await request(app.getHttpServer()).post(`/torneos/${T}/equipos`).send({ nombre: 'A' }).expect(401);
    await request(app.getHttpServer())
      .post(`/torneos/${T}/rondas/1/partidos`)
      .send({ localId: A, visitanteId: B })
      .expect(401);
  });
});

describe('DELETE /torneos/:torneoId/partidos/:partidoId (e2e)', () => {
  let app: INestApplication;
  const findById = vi.fn();
  const deleteMatch = vi.fn();
  const isSupervisorOf = vi.fn();
  const record = vi.fn();
  let roles: string[] = ['ADMIN'];
  let userId = U;
  let mustChangePassword = false;
  const auth = { Authorization: 'Bearer x' };
  const url = (query = '') => `/torneos/${T}/partidos/${M}${query}`;
  const summary = {
    match: {
      id: M, round: 1, date: null, status: 'pendiente',
      home: { id: A, name: 'A' }, away: { id: B, name: 'B' }, homeScore: null, awayScore: null,
    },
    deletedPredictions: 0,
    updatedStandings: 0,
  };

  beforeEach(async () => {
    roles = ['ADMIN'];
    userId = U;
    mustChangePassword = false;
    findById.mockReset().mockResolvedValue(tournament('publico'));
    deleteMatch.mockReset().mockResolvedValue(summary);
    isSupervisorOf.mockReset().mockResolvedValue(false);
    record.mockReset();
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(TournamentRepository)
      .useValue({ findById })
      .overrideProvider(TournamentSupervisorRepository)
      .useValue({ isSupervisorOf })
      .overrideProvider(FixtureRepository)
      .useValue({ deleteMatch })
      .overrideProvider(MatchDeletionAudit)
      .useValue({ record })
      .overrideProvider(TokenIssuer)
      .useValue({ verifyAccess: () => ({ sub: userId, passwordUpdatedAt: null }) })
      .overrideProvider(UserRepository)
      .useValue({
        findById: async (id: string) => ({ id, active: true, passwordUpdatedAt: null, mustChangePassword }),
      })
      .overrideProvider(RoleRepository)
      .useValue({ findNamesByUserId: async () => roles })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    app.useGlobalFilters(new AuthErrorFilter(), new TournamentErrorFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('204 sin cuerpo; sin query borrarPronosticos = false; audita la baja', async () => {
    const res = await request(app.getHttpServer()).delete(url()).set(auth).expect(204);
    expect(res.text).toBe('');
    expect(deleteMatch).toHaveBeenCalledWith(
      { tournamentId: T, matchId: M, deletePredictions: false },
      expect.any(Function),
    );
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ matchId: M, actorId: U, deletedPredictions: 0 }));
  });

  it('borrarPronosticos=true y =false llegan como booleanos', async () => {
    await request(app.getHttpServer()).delete(url('?borrarPronosticos=true')).set(auth).expect(204);
    expect(deleteMatch.mock.calls[0][0].deletePredictions).toBe(true);
    await request(app.getHttpServer()).delete(url('?borrarPronosticos=false')).set(auth).expect(204);
    expect(deleteMatch.mock.calls[1][0].deletePredictions).toBe(false);
  });

  it('400: UUID inválido, borrarPronosticos que no es true/false y query desconocida', async () => {
    await request(app.getHttpServer()).delete(`/torneos/x/partidos/${M}`).set(auth).expect(400);
    await request(app.getHttpServer()).delete(`/torneos/${T}/partidos/x`).set(auth).expect(400);
    await request(app.getHttpServer()).delete(url('?borrarPronosticos=si')).set(auth).expect(400);
    await request(app.getHttpServer()).delete(url('?borrarPronosticos=1')).set(auth).expect(400);
    await request(app.getHttpServer()).delete(url('?otra=1')).set(auth).expect(400);
    expect(deleteMatch).not.toHaveBeenCalled();
  });

  it('401 sin sesión; 403 con rol JUGADOR; 403 si no gestiona ese torneo', async () => {
    await request(app.getHttpServer()).delete(url()).expect(401);
    roles = ['JUGADOR'];
    await request(app.getHttpServer()).delete(url()).set(auth).expect(403);
    roles = ['SUPERVISOR'];
    userId = A;
    const res = await request(app.getHttpServer()).delete(url()).set(auth).expect(403);
    expect(res.body.message).toBe('No tenés permisos para gestionar este torneo');
    expect(deleteMatch).not.toHaveBeenCalled();
  });

  it('orden: guards antes que pipes (sin sesión y UUID inválido: 401); query repetida: 400', async () => {
    await request(app.getHttpServer()).delete(`/torneos/x/partidos/${M}`).expect(401);
    await request(app.getHttpServer())
      .delete(url('?borrarPronosticos=true&borrarPronosticos=true'))
      .set(auth)
      .expect(400);
    expect(deleteMatch).not.toHaveBeenCalled();
  });

  it('403 si debe cambiar la contraseña, antes de mirar el torneo', async () => {
    mustChangePassword = true;
    await request(app.getHttpServer()).delete(url()).set(auth).expect(403);
    expect(findById).not.toHaveBeenCalled();
    expect(deleteMatch).not.toHaveBeenCalled();
  });

  it('quien no gestiona un torneo finalizado recibe 403, no 409 torneo_finalizado', async () => {
    findById.mockResolvedValue(tournament('privado', 'finalizado'));
    roles = ['SUPERVISOR'];
    userId = A;
    const res = await request(app.getHttpServer()).delete(url()).set(auth).expect(403);
    expect(res.body.motivo).toBeUndefined();
    expect(deleteMatch).not.toHaveBeenCalled();
  });

  it('SADMIN de un torneo que no organiza: 204', async () => {
    roles = ['SADMIN'];
    userId = A;
    await request(app.getHttpServer()).delete(url()).set(auth).expect(204);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ actorId: A }));
  });

  it('supervisor de ese torneo: 204', async () => {
    roles = ['SUPERVISOR'];
    userId = A;
    isSupervisorOf.mockResolvedValue(true);
    await request(app.getHttpServer()).delete(url()).set(auth).expect(204);
    expect(isSupervisorOf).toHaveBeenCalledWith(T, A);
  });

  it('404 si el torneo no existe o el partido no es del torneo', async () => {
    findById.mockResolvedValueOnce(null);
    const t = await request(app.getHttpServer()).delete(url()).set(auth).expect(404);
    expect(t.body).toEqual({ statusCode: 404, message: 'El torneo no existe', error: 'Not Found' });
    deleteMatch.mockRejectedValueOnce(new MatchNotFoundError());
    const m = await request(app.getHttpServer()).delete(url()).set(auth).expect(404);
    expect(m.body).toEqual({ statusCode: 404, message: 'El partido no existe en este torneo', error: 'Not Found' });
    expect(record).not.toHaveBeenCalled();
  });

  it('409 con motivo: con_pronosticos (y cantidad), partido_jugado, torneo_finalizado', async () => {
    deleteMatch.mockRejectedValueOnce(new MatchHasPredictionsError(3));
    const con = await request(app.getHttpServer()).delete(url()).set(auth).expect(409);
    expect(con.body).toEqual({
      statusCode: 409,
      message: 'El partido tiene 3 pronósticos: para eliminarlo igual enviá borrarPronosticos=true',
      error: 'Conflict',
      motivo: 'con_pronosticos',
      pronosticos: 3,
    });
    deleteMatch.mockRejectedValueOnce(
      new MatchNotEditableError('No se puede eliminar un partido ya jugado', 'partido_jugado'),
    );
    const jugado = await request(app.getHttpServer()).delete(url()).set(auth).expect(409);
    expect(jugado.body).toEqual({
      statusCode: 409,
      message: 'No se puede eliminar un partido ya jugado',
      error: 'Conflict',
      motivo: 'partido_jugado',
    });
    // Finalizado: pre-chequeo del caso de uso (y también si lo detecta el lock).
    findById.mockResolvedValueOnce(tournament('publico', 'finalizado'));
    const fin = await request(app.getHttpServer()).delete(url()).set(auth).expect(409);
    expect(fin.body).toEqual({
      statusCode: 409,
      message: 'El torneo está finalizado y no admite cambios',
      error: 'Conflict',
      motivo: 'torneo_finalizado',
    });
    deleteMatch.mockRejectedValueOnce(new TournamentFinishedError());
    const lock = await request(app.getHttpServer()).delete(url()).set(auth).expect(409);
    expect(lock.body.motivo).toBe('torneo_finalizado');
    expect(record).not.toHaveBeenCalled();
  });

  it('declara 204, roles de gestor y el throttle de escrituras', () => {
    const handler = PartidosController.prototype.eliminarPartido;
    expect(Reflect.getMetadata('__httpCode__', handler)).toBe(204);
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN', 'SUPERVISOR']);
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(30);
    expect(Reflect.getMetadata('THROTTLER:TTLdefault', handler)).toBe(60_000);
  });
});

describe('DELETE /torneos/:torneoId/equipos/:equipoId (e2e)', () => {
  let app: INestApplication;
  const findById = vi.fn();
  const removeTeam = vi.fn();
  const isSupervisorOf = vi.fn();
  let roles: string[] = ['ADMIN'];
  let userId = U;
  const auth = { Authorization: 'Bearer x' };
  const url = `/torneos/${T}/equipos/${A}`;

  beforeEach(async () => {
    roles = ['ADMIN'];
    userId = U;
    findById.mockReset().mockResolvedValue(tournament('publico'));
    removeTeam.mockReset().mockResolvedValue(undefined);
    isSupervisorOf.mockReset().mockResolvedValue(false);
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(TournamentRepository)
      .useValue({ findById })
      .overrideProvider(TournamentSupervisorRepository)
      .useValue({ isSupervisorOf })
      .overrideProvider(FixtureRepository)
      .useValue({ removeTeam })
      .overrideProvider(TokenIssuer)
      .useValue({ verifyAccess: () => ({ sub: userId, passwordUpdatedAt: null }) })
      .overrideProvider(UserRepository)
      .useValue({
        findById: async (id: string) => ({ id, active: true, passwordUpdatedAt: null, mustChangePassword: false }),
      })
      .overrideProvider(RoleRepository)
      .useValue({ findNamesByUserId: async () => roles })
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: validationExceptionFactory,
      }),
    );
    app.useGlobalFilters(new AuthErrorFilter(), new TournamentErrorFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('204 sin cuerpo y quita el equipo del torneo', async () => {
    const res = await request(app.getHttpServer()).delete(url).set(auth).expect(204);
    expect(res.text).toBe('');
    expect(removeTeam).toHaveBeenCalledWith(T, A);
  });

  it('400 con UUID inválido; 401 sin sesión; 403 JUGADOR o quien no gestiona', async () => {
    await request(app.getHttpServer()).delete(`/torneos/${T}/equipos/x`).set(auth).expect(400);
    await request(app.getHttpServer()).delete(url).expect(401);
    roles = ['JUGADOR'];
    await request(app.getHttpServer()).delete(url).set(auth).expect(403);
    roles = ['SUPERVISOR'];
    userId = B;
    await request(app.getHttpServer()).delete(url).set(auth).expect(403);
    expect(removeTeam).not.toHaveBeenCalled();
  });

  it('supervisor de ese torneo y SADMIN: 204', async () => {
    roles = ['SUPERVISOR'];
    userId = B;
    isSupervisorOf.mockResolvedValue(true);
    await request(app.getHttpServer()).delete(url).set(auth).expect(204);
    roles = ['SADMIN'];
    isSupervisorOf.mockResolvedValue(false);
    await request(app.getHttpServer()).delete(url).set(auth).expect(204);
    expect(removeTeam).toHaveBeenCalledTimes(2);
  });

  it('404 si el equipo no es del torneo; 409 equipo_con_partidos y torneo_finalizado', async () => {
    removeTeam.mockRejectedValueOnce(new TeamNotFoundError());
    await request(app.getHttpServer()).delete(url).set(auth).expect(404);
    removeTeam.mockRejectedValueOnce(new TeamHasMatchesError(2));
    const con = await request(app.getHttpServer()).delete(url).set(auth).expect(409);
    expect(con.body).toMatchObject({ motivo: 'equipo_con_partidos', partidos: 2 });
    findById.mockResolvedValueOnce(tournament('publico', 'finalizado'));
    const fin = await request(app.getHttpServer()).delete(url).set(auth).expect(409);
    expect(fin.body.motivo).toBe('torneo_finalizado');
  });

  it('declara 204, roles de gestor y el throttle de escrituras', () => {
    const handler = PartidosController.prototype.quitarEquipo;
    expect(Reflect.getMetadata('__httpCode__', handler)).toBe(204);
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN', 'SUPERVISOR']);
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(30);
  });
});
