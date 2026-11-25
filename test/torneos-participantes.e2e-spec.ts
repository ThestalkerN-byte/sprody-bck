import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { TournamentParticipantRepository } from './../src/domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentSupervisorRepository } from './../src/domain/tournament-join-request/tournament-supervisor.repository.js';
import { ParticipantListingRepository } from './../src/domain/tournament-participant/participant-listing.js';
import { TokenIssuer } from './../src/domain/auth/token-issuer.js';
import { UserRepository } from './../src/domain/auth/user.repository.js';
import { RoleRepository } from './../src/domain/auth/role.repository.js';
import { Tournament } from './../src/domain/tournament/tournament.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

const T = '88888888-8888-4888-8888-888888888888';
const ORG = '22222222-2222-4222-8222-222222222222';
const J = '33333333-3333-4333-8333-333333333333';

function tournament(status: 'activo' | 'finalizado' = 'activo') {
  return new Tournament(
    T as never, ORG as never, ORG as never, null, 'Copa', 3, 'liga', 'publico',
    null, null, null, 'puntos_aciertos_fecha', 1, null, null, status,
  );
}

describe('Participantes (e2e)', () => {
  let app: INestApplication;
  const findById = vi.fn();
  const finish = vi.fn();
  const list = vi.fn();
  const remove = vi.fn();
  const isSupervisorOf = vi.fn();
  let roles: string[] = ['ADMIN'];
  let userId = ORG;

  beforeEach(async () => {
    roles = ['ADMIN'];
    userId = ORG;
    findById.mockReset().mockResolvedValue(tournament());
    finish.mockReset().mockResolvedValue(undefined);
    isSupervisorOf.mockReset().mockResolvedValue(false);
    remove.mockReset().mockResolvedValue(true);
    list.mockReset().mockResolvedValue({
      items: [
        {
          user: { id: J, firstName: 'Ana', lastName: null, email: 'ana@x.com' },
          joinedAt: new Date('2026-01-01T00:00:00Z'),
          points: 3,
          position: 1,
          isOrganizer: false,
          isSupervisor: false,
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
    });
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(TournamentRepository)
      .useValue({ findById, finish })
      .overrideProvider(TournamentSupervisorRepository)
      .useValue({ isSupervisorOf })
      .overrideProvider(TournamentParticipantRepository)
      .useValue({ remove })
      .overrideProvider(ParticipantListingRepository)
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

  it('GET participantes: 401 sin token, 200 para el organizador con email y meta', async () => {
    await request(app.getHttpServer()).get(`/torneos/${T}/participantes`).expect(401);
    const res = await request(app.getHttpServer()).get(`/torneos/${T}/participantes`).set(auth).expect(200);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
    expect(res.body.data[0].usuario.email).toBe('ana@x.com');
  });

  it('GET participantes: 403 para un jugador que no gestiona', async () => {
    roles = ['JUGADOR'];
    userId = J;
    await request(app.getHttpServer()).get(`/torneos/${T}/participantes`).set(auth).expect(403);
    expect(list).not.toHaveBeenCalled();
  });

  it('DELETE participantes/me usa el usuario del token y no pasa por ParseUUIDPipe', async () => {
    roles = ['JUGADOR'];
    userId = J;
    await request(app.getHttpServer()).delete(`/torneos/${T}/participantes/me`).set(auth).expect(204);
    expect(remove).toHaveBeenCalledWith(T, J, { onlyBeforeFirstPlayedMatch: true, expelledBy: null });
  });

  it('DELETE participantes/:usuarioId: 204 para el organizador, 409 al organizador, 400 con id inválido', async () => {
    await request(app.getHttpServer()).delete(`/torneos/${T}/participantes/${J}`).set(auth).expect(204);
    await request(app.getHttpServer()).delete(`/torneos/${T}/participantes/${ORG}`).set(auth).expect(409);
    await request(app.getHttpServer()).delete(`/torneos/${T}/participantes/otro`).set(auth).expect(400);
  });

  it('PATCH finalizar: 204 y, con el torneo finalizado, la baja responde 409', async () => {
    await request(app.getHttpServer()).patch(`/torneos/${T}/finalizar`).set(auth).expect(204);
    expect(finish).toHaveBeenCalledWith(T, ORG);
    findById.mockResolvedValue(tournament('finalizado'));
    await request(app.getHttpServer()).delete(`/torneos/${T}/participantes/${J}`).set(auth).expect(409);
  });
});
