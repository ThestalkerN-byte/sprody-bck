import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { UserSearchRepository } from './../src/domain/abstract/users/user-search.js';
import { UserSearchAudit } from './../src/domain/abstract/users/user-search-audit.js';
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
const OTRO = '44444444-4444-4444-8444-444444444444';
const U = '33333333-3333-4333-8333-333333333333';
const T = '88888888-8888-4888-8888-888888888888';

describe('Buscador de usuarios (e2e)', () => {
  let app: INestApplication;
  const searchFull = vi.fn();
  const searchRestricted = vi.fn();
  const audit = vi.fn();
  const findByUserId = vi.fn();
  const add = vi.fn();
  let roles: string[] = ['ADMIN'];

  beforeEach(async () => {
    roles = ['ADMIN'];
    searchFull.mockReset().mockResolvedValue([
      {
        id: U, firstName: 'Juan', lastName: 'Pérez', email: 'juan@x.com', roles: ['JUGADOR'],
        active: true, supervisedTournamentId: null,
      },
    ]);
    searchRestricted.mockReset().mockResolvedValue([{ id: U, firstName: 'Juan', lastName: 'Pérez', email: null }]);
    audit.mockReset();
    findByUserId.mockReset().mockResolvedValue(null);
    add.mockReset().mockResolvedValue(undefined);
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(UserSearchRepository)
      .useValue({ searchFull, searchRestricted })
      .overrideProvider(UserSearchAudit)
      .useValue({ record: audit })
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
      // El token es el id del usuario ('Bearer x' = ME), para probar cupos de usuarios distintos.
      .useValue({ verifyAccess: (t: string) => ({ sub: t === 'x' ? ME : t, passwordUpdatedAt: null }) })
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
    expect(searchFull).not.toHaveBeenCalled();
    expect(searchRestricted).not.toHaveBeenCalled();
  });

  it('ADMIN: modo restringido, limit recortado a 10, sin email ni roles ni supervisión', async () => {
    const res = await request(app.getHttpServer()).get('/usuarios?busqueda=Juan%20P&limit=20').set(auth).expect(200);
    expect(searchRestricted).toHaveBeenCalledWith({ text: 'Juan P', excludeUserId: ME }, 11);
    expect(searchFull).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith({ userId: ME, mode: 'restricted', textLength: 6, resultCount: 1, hasMore: false });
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
    expect(searchFull).toHaveBeenCalledWith({ text: 'juan', excludeUserId: ME }, 11);
    expect(audit).not.toHaveBeenCalled();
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
    expect(searchFull).not.toHaveBeenCalled();
    expect(searchRestricted).not.toHaveBeenCalled();
  });

  it('ADMIN: una búsqueda por prefijo nunca devuelve emails, aunque el repositorio no filtre', async () => {
    searchRestricted.mockResolvedValue([
      { id: U, firstName: 'Juan', lastName: 'Pérez', email: null },
      { id: OTRO, firstName: 'Juana', lastName: 'Paz', email: null },
    ]);
    const res = await request(app.getHttpServer()).get('/usuarios?busqueda=Jua').set(auth).expect(200);
    expect(res.body.items).toHaveLength(2);
    expect(JSON.stringify(res.body)).not.toContain('@');
  });

  it('429 en la búsqueda número 31 del minuto', async () => {
    for (let i = 0; i < 30; i++) {
      await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(200);
    }
    await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(429);
  });

  it('el límite cuenta por usuario: dos ADMIN desde la misma IP tienen cupos independientes', async () => {
    for (let i = 0; i < 30; i++) {
      await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(200);
    }
    await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(429);
    await request(app.getHttpServer())
      .get('/usuarios?busqueda=juan')
      .set({ Authorization: `Bearer ${OTRO}` })
      .expect(200);
  });

  it('el mismo usuario desde dos IPs comparte el cupo', async () => {
    const server = app.getHttpAdapter().getInstance();
    server.set('trust proxy', true);
    for (let i = 0; i < 30; i++) {
      await request(app.getHttpServer())
        .get('/usuarios?busqueda=juan')
        .set({ ...auth, 'X-Forwarded-For': i % 2 ? '10.0.0.1' : '10.0.0.2' })
        .expect(200);
    }
    await request(app.getHttpServer())
      .get('/usuarios?busqueda=juan')
      .set({ ...auth, 'X-Forwarded-For': '10.0.0.3' })
      .expect(429);
  });

  it('cupo diario: la búsqueda 301 del día responde 429 aunque no se supere el límite por minuto', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const start = Date.now();
      for (let i = 0; i < 300; i++) {
        // Avanza 3 s por búsqueda: 20 por minuto, debajo del límite de 30/min.
        vi.setSystemTime(start + i * 3_000);
        await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(200);
      }
      vi.setSystemTime(start + 300 * 3_000);
      const res = await request(app.getHttpServer()).get('/usuarios?busqueda=juan').set(auth).expect(429);
      expect(res.headers['retry-after-diario']).toBeDefined();
    } finally {
      vi.useRealTimers();
    }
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
