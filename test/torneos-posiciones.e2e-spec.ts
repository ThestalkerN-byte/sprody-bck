import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { StandingRepository } from './../src/domain/standing/standing.repository.js';
import { Tournament } from './../src/domain/tournament/tournament.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

const T = '88888888-8888-4888-8888-888888888888';
const U = '22222222-2222-4222-8222-222222222222';

function tournament(visibility: 'publico' | 'privado') {
  return new Tournament(
    T as never, U as never, U as never, null, 'Copa', 3, 'liga', visibility,
    null, null, null, 'puntos_aciertos_fecha', 1, 'secreto',
  );
}

describe('GET /torneos/:torneoId/posiciones (e2e)', () => {
  let app: INestApplication;
  const findById = vi.fn();
  const rank = vi.fn();

  beforeEach(async () => {
    findById.mockReset().mockResolvedValue(tournament('publico'));
    rank.mockReset().mockResolvedValue({
      items: [
        {
          position: 1,
          user: { id: U, firstName: 'Ana', lastName: null },
          points: 3,
          exactHits: 1,
          winnerHits: 1,
          evaluated: 1,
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
      .useValue({ findById })
      .overrideProvider(StandingRepository)
      .useValue({ rank })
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

  it('torneo público sin token: 200 con data y meta, sin email ni token', async () => {
    const res = await request(app.getHttpServer()).get(`/torneos/${T}/posiciones`).expect(200);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
    expect(res.body.data[0]).toMatchObject({ posicion: 1, recibePremio: true });
    expect(JSON.stringify(res.body)).not.toMatch(/email|secreto/);
  });

  it('torneo privado sin token: 403', async () => {
    findById.mockResolvedValue(tournament('privado'));
    await request(app.getHttpServer()).get(`/torneos/${T}/posiciones`).expect(403);
    expect(rank).not.toHaveBeenCalled();
  });

  it('torneo inexistente: 404', async () => {
    findById.mockResolvedValue(null);
    await request(app.getHttpServer()).get(`/torneos/${T}/posiciones`).expect(404);
  });

  it('torneoId inválido o query inválida: 400', async () => {
    await request(app.getHttpServer()).get('/torneos/no-uuid/posiciones').expect(400);
    await request(app.getHttpServer()).get(`/torneos/${T}/posiciones?limit=101`).expect(400);
    await request(app.getHttpServer()).get(`/torneos/${T}/posiciones?busqueda=ab`).expect(400);
  });
});
