import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

describe('GET /torneos (e2e)', () => {
  let app: INestApplication;
  const search = vi.fn();

  beforeEach(async () => {
    search.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, limit: 12 });
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(TournamentRepository)
      .useValue({ search })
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

  it('sin token responde 200 con data y meta', async () => {
    const res = await request(app.getHttpServer()).get('/torneos').expect(200);
    expect(res.body).toEqual({ data: [], meta: { page: 1, limit: 12, total: 0, totalPages: 0 } });
  });

  it('con token inválido se trata como anónimo', async () => {
    await request(app.getHttpServer()).get('/torneos').set('Authorization', 'Bearer basura').expect(200);
  });

  it('soloMisTorneos=true sin token responde 401', async () => {
    await request(app.getHttpServer()).get('/torneos?soloMisTorneos=true').expect(401);
    expect(search).not.toHaveBeenCalled();
  });

  it('todos=true sin token responde 401', async () => {
    await request(app.getHttpServer()).get('/torneos?todos=true').expect(401);
  });

  it('limit fuera de rango responde 400', async () => {
    await request(app.getHttpServer()).get('/torneos?limit=500').expect(400);
  });
});
