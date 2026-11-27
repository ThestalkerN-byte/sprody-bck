import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TokenIssuer } from './../src/domain/auth/token-issuer.js';
import { UserRepository } from './../src/domain/auth/user.repository.js';
import { RoleRepository } from './../src/domain/auth/role.repository.js';
import { SportRepository } from './../src/domain/sport/sport.repository.js';
import { Sport } from './../src/domain/sport/sport.js';
import {
  ScoringTemplateRepository,
  type ScoringTemplateListing,
  type VisibleTemplatesCriteria,
} from './../src/domain/scoring-template/scoring-template.repository.js';
import { ScoringTemplate } from './../src/domain/scoring-template/scoringTemplate.js';
import { TournamentCatalog } from './../src/domain/tournament-join-request/tournament.catalog.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { Tournament } from './../src/domain/tournament/tournament.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

const ANA = '22222222-2222-4222-8222-222222222222';
const BETO = '33333333-3333-4333-8333-333333333333';
const ROOT = '44444444-4444-4444-8444-444444444444';
const JUGADOR = '55555555-5555-4555-8555-555555555555';
const SUPER = '66666666-6666-4666-8666-666666666666';
/** ADMIN que todavía tiene que cambiar la contraseña. */
const MUST = '77777777-7777-4777-8777-777777777777';
const FUTBOL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TENIS = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SYS = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const DE_ANA = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const DE_BETO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const SYS_TENIS = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const TORNEO = '88888888-8888-4888-8888-888888888888';

const ROLES: Record<string, string[]> = {
  [ANA]: ['ADMIN'],
  [BETO]: ['ADMIN'],
  [ROOT]: ['SADMIN'],
  [JUGADOR]: ['JUGADOR'],
  [SUPER]: ['SUPERVISOR'],
  [MUST]: ['ADMIN'],
};

const listing = (id: string, sportId: string, owner: string | null, name: string): ScoringTemplateListing => ({
  template: new ScoringTemplate(id as never, sportId as never, owner as never, name, null, true),
  rules: { exact: 3, winner: 1 },
});
const TEMPLATES = [
  listing(SYS, FUTBOL, null, 'Clásica'),
  listing(DE_ANA, FUTBOL, ANA, 'De Ana'),
  listing(DE_BETO, FUTBOL, BETO, 'De Beto'),
  listing(SYS_TENIS, TENIS, null, 'Clásica'),
];

/** Mismo filtro que el SQL de PgScoringTemplateRepository. */
class MemTemplates extends ScoringTemplateRepository {
  async listVisible(c: VisibleTemplatesCriteria) {
    return TEMPLATES.filter(
      ({ template: t }) =>
        (!c.sportId || t.sportId === c.sportId) &&
        (c.all || t.ownerId === null || t.ownerId === c.viewerId),
    );
  }
}

describe('Catálogo de deportes y plantillas (e2e)', () => {
  let app: INestApplication;
  let stored: Tournament;
  const update = vi.fn();
  const create = vi.fn();

  beforeEach(async () => {
    stored = new Tournament(
      TORNEO as never, ANA as never, FUTBOL as never, SYS as never, 'Copa', 3, 'liga', 'publico',
      null, null, null, 'puntos_aciertos_fecha', 0, null, null, 'activo',
    );
    update.mockReset().mockResolvedValue(undefined);
    create.mockReset().mockResolvedValue(undefined);
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(SportRepository)
      .useValue({ listActive: async () => [new Sport(FUTBOL as never, 'Fútbol', 'goles', true)] })
      .overrideProvider(ScoringTemplateRepository)
      .useValue(new MemTemplates())
      .overrideProvider(TournamentCatalog)
      .useValue({
        isSportAvailable: async (id: string) => id === FUTBOL || id === TENIS,
        findTemplate: async (id: string) => {
          const t = TEMPLATES.find((x) => x.template.id === id)?.template;
          return t ? { active: true, sportId: t.sportId, ownerId: t.ownerId } : null;
        },
      })
      .overrideProvider(TournamentRepository)
      .useValue({
        findById: async (id: string) => (id === TORNEO ? stored : null),
        create,
        update,
        usage: async () => ({ participants: false, teams: false, matches: false, playedMatches: false }),
      })
      .overrideProvider(TokenIssuer)
      // El token es el id del usuario.
      .useValue({ verifyAccess: (t: string) => ({ sub: t, passwordUpdatedAt: null }) })
      .overrideProvider(UserRepository)
      .useValue({
        findById: async (id: string) => ({
          id, active: true, passwordUpdatedAt: null, mustChangePassword: id === MUST,
          email: 'x@x.com', name: 'X', lastName: null,
        }),
      })
      .overrideProvider(RoleRepository)
      .useValue({ findNamesByUserId: async (id: string) => ROLES[id] ?? [] })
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

  const as = (userId: string) => ({ Authorization: `Bearer ${userId}` });
  const ids = (body: Array<{ id: string }>) => body.map((p) => p.id);

  describe('GET /deportes', () => {
    it('anónimo: 200 con los deportes y Cache-Control public', async () => {
      const res = await request(app.getHttpServer()).get('/deportes').expect(200);
      expect(res.headers['cache-control']).toBe('public, max-age=300');
      expect(res.body).toEqual([{ id: FUTBOL, nombre: 'Fútbol', tipoMarcador: 'goles' }]);
    });

    it('el pedido 61 en un minuto responde 429', async () => {
      const server = app.getHttpServer();
      for (let i = 0; i < 60; i++) await request(server).get('/deportes').expect(200);
      await request(server).get('/deportes').expect(429);
    });
  });

  describe('GET /plantillas', () => {
    it('401 sin sesión; 403 para JUGADOR y SUPERVISOR', async () => {
      await request(app.getHttpServer()).get('/plantillas').expect(401);
      await request(app.getHttpServer()).get('/plantillas').set(as(JUGADOR)).expect(403);
      await request(app.getHttpServer()).get('/plantillas').set(as(SUPER)).expect(403);
    });

    it('un ADMIN que debe cambiar la contraseña recibe 403 (no la lista)', async () => {
      const res = await request(app.getHttpServer()).get('/plantillas').set(as(MUST)).expect(403);
      expect(JSON.stringify(res.body)).not.toContain(SYS);
      // /deportes es pública: sigue respondiendo.
      await request(app.getHttpServer()).get('/deportes').set(as(MUST)).expect(200);
    });

    it('d25: un ADMIN ve las del sistema y la suya, nunca la de otro ADMIN', async () => {
      const ana = await request(app.getHttpServer()).get('/plantillas').set(as(ANA)).expect(200);
      expect(ids(ana.body)).toEqual([SYS, DE_ANA, SYS_TENIS]);
      expect(JSON.stringify(ana.body)).not.toContain(DE_BETO);
      expect(JSON.stringify(ana.body)).not.toContain(BETO);
      const beto = await request(app.getHttpServer()).get('/plantillas').set(as(BETO)).expect(200);
      expect(ids(beto.body)).toEqual([SYS, DE_BETO, SYS_TENIS]);
      expect(JSON.stringify(beto.body)).not.toContain(DE_ANA);
    });

    it('un SADMIN ve las dos personalizadas, con tipo y organizadorId', async () => {
      const res = await request(app.getHttpServer()).get('/plantillas').set(as(ROOT)).expect(200);
      expect(ids(res.body)).toEqual([SYS, DE_ANA, DE_BETO, SYS_TENIS]);
      expect(res.body[2]).toEqual({
        id: DE_BETO, deporteId: FUTBOL, nombre: 'De Beto', descripcion: null, tipo: 'personalizada',
        organizadorId: BETO, reglas: { resultadoExacto: 3, aciertoGanador: 1 },
      });
      expect(res.body[0]).toMatchObject({ tipo: 'sistema', organizadorId: null });
      expect(res.headers['cache-control']).toBe('private, no-cache');
      expect(res.headers.vary).toMatch(/Authorization/);
      expect(res.headers.vary).toMatch(/Cookie/);
    });

    it('?deporteId= filtra; inválido o con params extra responde 400', async () => {
      const res = await request(app.getHttpServer()).get(`/plantillas?deporteId=${TENIS}`).set(as(ANA)).expect(200);
      expect(ids(res.body)).toEqual([SYS_TENIS]);
      await request(app.getHttpServer()).get('/plantillas?deporteId=futbol').set(as(ANA)).expect(400);
      await request(app.getHttpServer()).get(`/plantillas?organizadorId=${BETO}`).set(as(ANA)).expect(400);
    });
  });

  describe('POST/PATCH /torneos con plantilla', () => {
    const body = (plantillaId: string) => ({
      nombre: 'Copa', deporteId: FUTBOL, formato: 'liga', visibilidad: 'publico', cantidadRondas: 3, plantillaId,
    });

    it('d25: POST con la plantilla de otro ADMIN es 400 con el mismo cuerpo que una inexistente', async () => {
      const ajena = await request(app.getHttpServer()).post('/torneos').set(as(ANA)).send(body(DE_BETO)).expect(400);
      const inexistente = await request(app.getHttpServer())
        .post('/torneos').set(as(ANA)).send(body('99999999-9999-4999-8999-999999999999')).expect(400);
      expect(ajena.body).toEqual(inexistente.body);
      expect(ajena.body.errors).toEqual([
        { field: 'plantillaId', message: 'La plantilla no existe o no está disponible' },
      ]);
      expect(create).not.toHaveBeenCalled();
    });

    it('POST con una de otro deporte es 400; con la propia, 201', async () => {
      const res = await request(app.getHttpServer()).post('/torneos').set(as(ANA)).send(body(SYS_TENIS)).expect(400);
      expect(res.body.errors).toEqual([
        { field: 'plantillaId', message: 'La plantilla no corresponde al deporte del torneo' },
      ]);
      const ok = await request(app.getHttpServer()).post('/torneos').set(as(ANA)).send(body(DE_ANA)).expect(201);
      expect(ok.body.plantillaId).toBe(DE_ANA);
    });

    it('PATCH con plantilla ajena o de otro deporte es 400; la propia re-copia reglas', async () => {
      const ajena = await request(app.getHttpServer())
        .patch(`/torneos/${TORNEO}`).set(as(ANA)).send({ plantillaId: DE_BETO }).expect(400);
      expect(ajena.body.errors).toEqual([
        { field: 'plantillaId', message: 'La plantilla no existe o no está disponible' },
      ]);
      await request(app.getHttpServer())
        .patch(`/torneos/${TORNEO}`).set(as(ANA)).send({ plantillaId: SYS_TENIS }).expect(400);
      expect(update).not.toHaveBeenCalled();
      const ok = await request(app.getHttpServer())
        .patch(`/torneos/${TORNEO}`).set(as(ANA)).send({ plantillaId: DE_ANA }).expect(200);
      expect(ok.body.plantillaId).toBe(DE_ANA);
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ templateId: DE_ANA }),
        null,
        expect.objectContaining({ templateChanged: true }),
      );
    });

    it('d26: un SADMIN que edita el torneo de Ana usa la de Ana, no la de otro ADMIN', async () => {
      await request(app.getHttpServer())
        .patch(`/torneos/${TORNEO}`).set(as(ROOT)).send({ plantillaId: DE_BETO }).expect(400);
      await request(app.getHttpServer())
        .patch(`/torneos/${TORNEO}`).set(as(ROOT)).send({ plantillaId: DE_ANA }).expect(200);
    });
  });
});
