import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { FixtureRepository } from './../src/domain/match/fixture.repository.js';
import { Tournament } from './../src/domain/tournament/tournament.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

const T = '88888888-8888-4888-8888-888888888888';
const U = '22222222-2222-4222-8222-222222222222';
const A = '44444444-4444-4444-8444-444444444444';
const B = '55555555-5555-4555-8555-555555555555';
const M = '33333333-3333-4333-8333-333333333333';

function tournament(visibility: 'publico' | 'privado') {
  return new Tournament(
    T as never, U as never, U as never, null, 'Copa', 3, 'liga', visibility,
    null, null, null, 'puntos_aciertos_fecha', 1, 'secreto',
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
