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

  it('un privado visto por anónimo sale reducido: sin organizador, descripción ni ubicación', async () => {
    search.mockResolvedValue({
      items: [
        {
          id: '88888888-8888-4888-8888-888888888888',
          organizerId: '22222222-2222-4222-8222-222222222222',
          sportId: '55555555-5555-4555-8555-555555555555',
          templateId: null,
          name: 'Prode oficina',
          description: 'Solo para el equipo',
          roundCount: 3,
          format: 'liga',
          visibility: 'privado',
          city: 'Rosario',
          venue: 'Club',
          predictionDeadline: null,
          tieBreakCriterion: 'puntos_aciertos_fecha',
          prizePlaces: 0,
          sportName: 'Fútbol',
          participantCount: 5,
          viewerIsMember: false,
        },
      ],
      total: 1,
      page: 1,
      limit: 12,
    });
    const res = await request(app.getHttpServer()).get('/torneos').expect(200);
    expect(res.body.data[0]).toEqual({
      id: '88888888-8888-4888-8888-888888888888',
      nombre: 'Prode oficina',
      deporteId: '55555555-5555-4555-8555-555555555555',
      deporteNombre: 'Fútbol',
      visibilidad: 'privado',
      cantidadParticipantes: 5,
    });
  });

  it('busqueda de 2 caracteres responde 400 y page mayor a 200 responde 400', async () => {
    await request(app.getHttpServer()).get('/torneos?busqueda=ab').expect(400);
    await request(app.getHttpServer()).get('/torneos?page=201').expect(400);
  });

  it('limita los pedidos por IP: el 61.º en un minuto responde 429', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 60; i++) {
      await request(server).get('/torneos').expect(200);
    }
    await request(server).get('/torneos').expect(429);
  });
});
