import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { StandingRepository } from './../src/domain/standing/standing.repository.js';
import { FixtureRepository } from './../src/domain/match/fixture.repository.js';
import { Tournament } from './../src/domain/tournament/tournament.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

/**
 * La regla de lint `no-sensitive-in-presenter` solo ve `.email` escrito como acceso a propiedad:
 * un spread o una desestructuración en un presenter lo dejaría pasar. Este test recorre las
 * respuestas públicas (sin sesión) con datos de repositorio "contaminados" con emails en todos
 * lados y verifica que ninguna respuesta contiene un '@'.
 */
const T = '88888888-8888-4888-8888-888888888888';
const U = '22222222-2222-4222-8222-222222222222';
const A = '44444444-4444-4444-8444-444444444444';
const B = '55555555-5555-4555-8555-555555555555';
const M = '33333333-3333-4333-8333-333333333333';
const LEAK = { email: 'filtrado@example.com', organizerEmail: 'org@example.com' };
/** Alias de un privado con costo: un anónimo no lo puede ver (inscripcion-torneo, d7/d11). */
const ALIAS_LEAK = 'alias.contaminante';

function tournament() {
  const t = new Tournament(
    T as never, U as never, U as never, null, 'Copa', 3, 'liga', 'publico',
    null, null, null, 'puntos_aciertos_fecha', 1, 'secreto',
  );
  return Object.assign(t, LEAK);
}

describe('Respuestas públicas sin emails (e2e)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    const team = (id: string, name: string) => ({ id, name, ...LEAK });
    const tournaments = {
      findById: vi.fn().mockResolvedValue(tournament()),
      search: vi.fn().mockResolvedValue({
        items: [
          {
            id: T, organizerId: U, sportId: B, templateId: null, name: 'Copa', description: 'Desc',
            roundCount: 3, format: 'liga', visibility: 'publico', city: null, venue: null,
            predictionDeadline: null, tieBreakCriterion: 'puntos_aciertos_fecha', prizePlaces: 0,
            sportName: 'Fútbol', participantCount: 2, viewerIsMember: false, status: 'activo',
            entryFee: null, transferAlias: null,
            ...LEAK,
          },
          {
            id: M, organizerId: U, sportId: B, templateId: null, name: 'Privado', description: 'Desc',
            roundCount: 3, format: 'liga', visibility: 'privado', city: null, venue: null,
            predictionDeadline: null, tieBreakCriterion: 'puntos_aciertos_fecha', prizePlaces: 0,
            sportName: 'Fútbol', participantCount: 2, viewerIsMember: false, status: 'activo',
            entryFee: 5000, transferAlias: ALIAS_LEAK,
            ...LEAK,
          },
        ],
        total: 2, page: 1, limit: 12,
      }),
    };
    const standings = {
      rank: vi.fn().mockResolvedValue({
        items: [
          {
            position: 1, points: 3, exactHits: 1, winnerHits: 1, evaluated: 1, ...LEAK,
            user: { id: U, firstName: 'Ana', lastName: 'Pérez', ...LEAK },
          },
        ],
        total: 1, page: 1, limit: 20,
      }),
    };
    const fixture = {
      listTeams: vi.fn().mockResolvedValue([team(A, 'A'), team(B, 'B')]),
      roundFixture: vi.fn().mockResolvedValue({
        round: 1,
        rounds: [{ number: 1, matches: 1, pending: 1 }],
        matches: [
          {
            id: M, round: 1, date: new Date('2099-01-01T00:00:00Z'), status: 'pendiente',
            home: team(A, 'A'), away: team(B, 'B'), homeScore: null, awayScore: null, ...LEAK,
          },
        ],
        now: new Date('2026-11-25T00:00:00Z'),
      }),
    };
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(TournamentRepository)
      .useValue(tournaments)
      .overrideProvider(StandingRepository)
      .useValue(standings)
      .overrideProvider(FixtureRepository)
      .useValue(fixture)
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

  it.each([
    ['listado de torneos', '/torneos'],
    ['posiciones', `/torneos/${T}/posiciones`],
    ['partidos de una fecha', `/torneos/${T}/partidos?jornada=1`],
    ['equipos', `/torneos/${T}/equipos`],
  ])('%s: 200 y ningún email en el cuerpo', async (_name, path) => {
    const res = await request(app.getHttpServer()).get(path).expect(200);
    const body = JSON.stringify(res.body);
    expect(body.length).toBeGreaterThan(2);
    expect(body).not.toContain('@');
    expect(body).not.toContain('secreto');
    expect(body).not.toContain(ALIAS_LEAK);
  });
});
