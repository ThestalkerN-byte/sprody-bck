import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { UserSearchRepository } from './../src/domain/abstract/users/user-search.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from './../src/domain/tournament-join-request/tournament-supervisor.repository.js';
import { TokenIssuer } from './../src/domain/auth/token-issuer.js';
import { UserRepository } from './../src/domain/auth/user.repository.js';
import { RoleRepository } from './../src/domain/auth/role.repository.js';
import { Tournament } from './../src/domain/tournament/tournament.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

const ME = '22222222-2222-4222-8222-222222222222';
const U = '33333333-3333-4333-8333-333333333333';
const T = '88888888-8888-4888-8888-888888888888';

describe('Buscador de usuarios (e2e)', () => {
  let app: INestApplication;
  const search = vi.fn();
  const findByUserId = vi.fn();
  const add = vi.fn();
  let roles: string[] = ['ADMIN'];

  beforeEach(async () => {
    roles = ['ADMIN'];
    search.mockReset().mockResolvedValue([
      {
        id: U, firstName: 'Juan', lastName: 'Pérez', email: 'juan@x.com', roles: ['JUGADOR'],
        active: true, supervisedTournamentId: null, exactEmailMatch: false,
      },
    ]);
    findByUserId.mockReset().mockResolvedValue(null);
    add.mockReset().mockResolvedValue(undefined);
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(UserSearchRepository)
      .useValue({ search })
      .overrideProvider(TournamentRepository)
      .useValue({
        findById: async () =>
          new Tournament(
            T as never, ME as never, ME as never, null, 'Copa', 3, 'liga', 'publico',
            null, null, null, 'puntos_aciertos_fecha', 1, null, null, 'activo',
          ),
      })
      .overrideProvider(TournamentSupervisorRepository)
      .useValue({ findByUserId, add })
      .overrideProvider(TokenIssuer)
      .useValue({ verifyAccess: () => ({ sub: ME, passwordUpdatedAt: null }) })
      .overrideProvider(UserRepository)
      .useValue({
        findById: async (id: string) => ({
          id, active: true, passwordUpdatedAt: null, mustChangePassword: false,
          email: 'juan@x.com', name: 'Juan', lastName: 'Pérez',
        }),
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

  const auth = { Authorization: 'Bearer x' };

  it('401 sin token; 403 para JUGADOR y SUPERVISOR', async () => {
    await request(app.getHttpServer()).get('/usuarios?busqueda=juan').expect(401);
    for (const r of [['JUGADOR'], ['SUPERVISOR']]) {
      roles = r;
      await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(403);
    }
    expect(search).not.toHaveBeenCalled();
  });

  it('ADMIN: modo restringido, limit recortado a 10, sin email ni roles ni supervisión', async () => {
    const res = await request(app.getHttpServer()).get('/usuarios?busqueda=Juan%20P&limit=20').set(auth).expect(200);
    expect(search).toHaveBeenCalledWith({ text: 'Juan P', mode: 'restricted', excludeUserId: ME }, 11);
    expect(res.body).toEqual({
      items: [{ id: U, nombre: 'Juan', apellido: 'Pérez', email: null }],
      limit: 10,
      hayMas: false,
    });
    expect(JSON.stringify(res.body)).not.toContain('@');
  });

  it('SADMIN: modo completo con email, roles, activo y supervisaTorneoId', async () => {
    roles = ['SADMIN'];
    const res = await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(200);
    expect(search).toHaveBeenCalledWith({ text: 'juan', mode: 'full', excludeUserId: ME }, 11);
    expect(res.body.items[0]).toEqual({
      id: U, nombre: 'Juan', apellido: 'Pérez', email: 'juan@x.com', roles: ['JUGADOR'],
      activo: true, supervisaTorneoId: null,
    });
  });

  it('400 por validación', async () => {
    await request(app.getHttpServer()).get('/usuarios').set(auth).expect(400);
    await request(app.getHttpServer()).get('/usuarios?busqueda=ab').set(auth).expect(400);
    await request(app.getHttpServer()).get('/usuarios?busqueda=juan&limit=21').set(auth).expect(400);
    await request(app.getHttpServer()).get('/usuarios?busqueda=juan&page=2').set(auth).expect(400);
    expect(search).not.toHaveBeenCalled();
  });

  it('429 en la búsqueda número 31 del minuto', async () => {
    for (let i = 0; i < 30; i++) {
      await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(200);
    }
    await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(429);
  });

  it('flujo completo: el ADMIN busca, toma el id y lo asigna como supervisor', async () => {
    const res = await request(app.getHttpServer()).get('/usuarios?busqueda=Juan%20P').set(auth).expect(200);
    const usuarioId = res.body.items[0].id;
    await request(app.getHttpServer())
      .post(`/torneos/${T}/supervisores`)
      .set(auth)
      .send({ usuarioId })
      .expect(201);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ userId: usuarioId, tournamentId: T }));
  });
});
