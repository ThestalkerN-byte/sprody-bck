import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from './../src/domain/tournament-join-request/tournament-supervisor.repository.js';
import { JoinRequestListingRepository } from './../src/domain/tournament-join-request/join-request-listing.js';
import { TournamentJoinRequest } from './../src/domain/tournament-join-request/tournamentJoinRequest.js';
import { TokenIssuer } from './../src/domain/auth/token-issuer.js';
import { UserRepository } from './../src/domain/auth/user.repository.js';
import { RoleRepository } from './../src/domain/auth/role.repository.js';
import { Tournament } from './../src/domain/tournament/tournament.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

const R = '44444444-4444-4444-8444-444444444444';
const T = '88888888-8888-4888-8888-888888888888';
const ORG = '22222222-2222-4222-8222-222222222222';
const J = '33333333-3333-4333-8333-333333333333';

function tournament(status: 'activo' | 'finalizado' = 'activo') {
  return new Tournament(
    T as never, ORG as never, ORG as never, null, 'Copa', 3, 'liga', 'publico',
    null, null, null, 'puntos_aciertos_fecha', 1, null, null, status,
  );
}

describe('Solicitudes paginadas (e2e)', () => {
  let app: INestApplication;
  const findById = vi.fn();
  const list = vi.fn();
  const isSupervisorOf = vi.fn();
  let roles: string[] = ['ADMIN'];
  let userId = ORG;

  beforeEach(async () => {
    roles = ['ADMIN'];
    userId = ORG;
    findById.mockReset().mockResolvedValue(tournament());
    isSupervisorOf.mockReset().mockResolvedValue(false);
    list.mockReset().mockResolvedValue({
      items: [
        {
          request: new TournamentJoinRequest(
            R as never, T as never, J as never, 'pendiente', new Date('2026-01-01T00:00:00Z'), null, null,
          ),
          requester: { id: J, firstName: 'Ana', lastName: null, email: 'ana@x.com' },
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
    });
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(TournamentRepository)
      .useValue({ findById })
      .overrideProvider(TournamentSupervisorRepository)
      .useValue({ isSupervisorOf })
      .overrideProvider(JoinRequestListingRepository)
      .useValue({ list })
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

  const auth = { Authorization: 'Bearer x' };
  const url = `/torneos/${T}/solicitudes`;

  it('401 sin token; 200 con { data, meta } y el solicitante con email para el organizador', async () => {
    await request(app.getHttpServer()).get(url).expect(401);
    const res = await request(app.getHttpServer()).get(url).set(auth).expect(200);
    expect(res.body.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
    expect(res.body.data[0]).toMatchObject({
      id: R,
      usuarioId: J,
      estado: 'pendiente',
      solicitante: { id: J, nombre: 'Ana', apellido: null, email: 'ana@x.com' },
    });
  });

  it('sin estado no filtra; con estado, página, límite y búsqueda los pasa al listado', async () => {
    await request(app.getHttpServer()).get(url).set(auth).expect(200);
    expect(list).toHaveBeenLastCalledWith(T, { status: undefined, text: undefined }, { page: 1, limit: 10 });
    await request(app.getHttpServer())
      .get(`${url}?page=2&limit=5&estado=pendiente&busqueda=ana`)
      .set(auth)
      .expect(200);
    expect(list).toHaveBeenLastCalledWith(T, { status: 'pendiente', text: 'ana' }, { page: 2, limit: 5 });
  });

  it('400 con limit=51, estado inválido o búsqueda corta', async () => {
    await request(app.getHttpServer()).get(`${url}?limit=51`).set(auth).expect(400);
    await request(app.getHttpServer()).get(`${url}?estado=x`).set(auth).expect(400);
    await request(app.getHttpServer()).get(`${url}?busqueda=ab`).set(auth).expect(400);
    expect(list).not.toHaveBeenCalled();
  });

  it('403 para un jugador y para un ADMIN que no gestiona ese torneo', async () => {
    roles = ['JUGADOR'];
    userId = J;
    await request(app.getHttpServer()).get(url).set(auth).expect(403);
    roles = ['ADMIN'];
    await request(app.getHttpServer()).get(url).set(auth).expect(403);
    expect(list).not.toHaveBeenCalled();
  });

  it('403 para un supervisor de otro torneo, sin emails en la respuesta', async () => {
    roles = ['SUPERVISOR'];
    userId = J;
    isSupervisorOf.mockResolvedValue(false);
    const res = await request(app.getHttpServer()).get(url).set(auth).expect(403);
    expect(isSupervisorOf).toHaveBeenCalled();
    expect(JSON.stringify(res.body)).not.toContain('@');
    expect(list).not.toHaveBeenCalled();
  });

  it('404 si el torneo no existe', async () => {
    findById.mockResolvedValue(null);
    await request(app.getHttpServer()).get(url).set(auth).expect(404);
  });
});
