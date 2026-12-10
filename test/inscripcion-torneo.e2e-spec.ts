import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module.js';
import { ConnectionManager } from './../src/infrastructure/database/connectionManager.js';
import { TokenIssuer } from './../src/domain/auth/token-issuer.js';
import { UserRepository } from './../src/domain/auth/user.repository.js';
import { RoleRepository } from './../src/domain/auth/role.repository.js';
import { TournamentCatalog } from './../src/domain/tournament-join-request/tournament.catalog.js';
import { TournamentRepository } from './../src/domain/tournament-join-request/tournament.repository.js';
import { Tournament } from './../src/domain/tournament/tournament.js';
import { type TournamentCard } from './../src/domain/tournament/tournament-search.js';
import { TournamentErrorFilter } from './../src/torneos/tournament-error.filter.js';
import { AuthErrorFilter } from './../src/auth/auth-error.filter.js';
import { validationExceptionFactory } from './../src/auth/validation-exception.js';

/** Inscripción del torneo: costo y alias (openspec/changes/inscripcion-torneo). */
const ANA = '22222222-2222-4222-8222-222222222222';
const BETO = '33333333-3333-4333-8333-333333333333';
const ROOT = '44444444-4444-4444-8444-444444444444';
const JUGADOR = '55555555-5555-4555-8555-555555555555';
const SUPER = '66666666-6666-4666-8666-666666666666';
/** ADMIN que todavía tiene que cambiar la contraseña: GET /torneos lo trata como anónimo. */
const MUST = '77777777-7777-4777-8777-777777777777';
const FUTBOL = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TORNEO = '88888888-8888-4888-8888-888888888888';
const ALIAS = 'torneo.sprody.mp';

const ROLES: Record<string, string[]> = {
  [ANA]: ['ADMIN'],
  [BETO]: ['ADMIN'],
  [ROOT]: ['SADMIN'],
  [JUGADOR]: ['JUGADOR'],
  [SUPER]: ['SUPERVISOR'],
  [MUST]: ['ADMIN'],
};

const card = (overrides: Partial<TournamentCard>): TournamentCard => ({
  id: TORNEO as never,
  organizerId: ANA as never,
  sportId: FUTBOL as never,
  templateId: null,
  templateIsCustom: false,
  name: 'Copa Amigos',
  description: 'Del grupo',
  roundCount: 3,
  format: 'liga',
  visibility: 'privado',
  city: null,
  venue: null,
  predictionDeadline: null,
  tieBreakCriterion: 'puntos_aciertos_fecha',
  prizePlaces: 0,
  status: 'activo',
  entryFee: 5000,
  transferAlias: ALIAS,
  sportName: 'Fútbol',
  participantCount: 8,
  viewerIsMember: false,
  ...overrides,
});

const RESTRICTED = {
  id: TORNEO,
  nombre: 'Copa Amigos',
  deporteId: FUTBOL,
  deporteNombre: 'Fútbol',
  visibilidad: 'privado',
  cantidadParticipantes: 8,
};

describe('Inscripción del torneo (e2e)', () => {
  let app: INestApplication;
  let stored: Tournament;
  const update = vi.fn();
  const create = vi.fn();
  const search = vi.fn();
  const usage = vi.fn();

  const tournament = (visibility: 'publico' | 'privado', fee: number | null, alias: string | null) =>
    new Tournament(
      TORNEO as never, ANA as never, FUTBOL as never, null, 'Copa', 3, 'liga', visibility,
      null, null, null, 'puntos_aciertos_fecha', 0, visibility === 'privado' ? 'tok' : null, null,
      'activo', fee, alias,
    );

  beforeEach(async () => {
    stored = tournament('privado', 5000, ALIAS);
    update.mockReset().mockResolvedValue(undefined);
    create.mockReset().mockResolvedValue(undefined);
    search.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, limit: 12 });
    usage.mockReset().mockResolvedValue({ participants: true, teams: true, matches: true, playedMatches: true });
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ onModuleInit: async () => undefined, onModuleDestroy: async () => undefined })
      .overrideProvider(TournamentCatalog)
      .useValue({ isSportAvailable: async (id: string) => id === FUTBOL, findTemplate: async () => null })
      .overrideProvider(TournamentRepository)
      .useValue({
        findById: async (id: string) => (id === TORNEO ? stored : null),
        create,
        update,
        usage,
        search,
      })
      .overrideProvider(TokenIssuer)
      // El token es el id del usuario.
      .useValue({ verifyAccess: (t: string) => ({ sub: t, passwordUpdatedAt: null }) })
      .overrideProvider(UserRepository)
      .useValue({
        findById: async (id: string) =>
          ROLES[id]
            ? {
                id, active: true, passwordUpdatedAt: null, mustChangePassword: id === MUST,
                email: 'x@x.com', name: 'X', lastName: null,
              }
            : null,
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
  const fieldErrors = (body: { errors?: Array<{ field: string; message: string }> }) => body.errors ?? [];

  describe('POST /torneos', () => {
    const alta = {
      nombre: 'Copa Amigos', deporteId: FUTBOL, formato: 'liga', visibilidad: 'privado', cantidadRondas: 5,
    };

    it('privado con costo y alias (recortado): 201 con los dos campos', async () => {
      const res = await request(app.getHttpServer())
        .post('/torneos')
        .set(as(ANA))
        .send({ ...alta, costoInscripcion: 5000, aliasTransferencia: `  ${ALIAS}  ` })
        .expect(201);
      expect(res.body).toMatchObject({ costoInscripcion: 5000, aliasTransferencia: ALIAS });
      expect(create.mock.calls[0][0]).toMatchObject({ entryFee: 5000, transferAlias: ALIAS });
    });

    it('sin los campos, con null o con alias vacío y costo null: 201 gratis', async () => {
      for (const extra of [{}, { costoInscripcion: null, aliasTransferencia: null }, { costoInscripcion: null, aliasTransferencia: '  ' }]) {
        const res = await request(app.getHttpServer()).post('/torneos').set(as(ANA)).send({ ...alta, ...extra }).expect(201);
        expect(res.body).toMatchObject({ costoInscripcion: null, aliasTransferencia: null });
      }
    });

    it.each([0, -1, 1_000_000_000, 1500.5, '5000'])('costo %j: 400 en costoInscripcion', async (costoInscripcion) => {
      const res = await request(app.getHttpServer())
        .post('/torneos')
        .set(as(ANA))
        .send({ ...alta, costoInscripcion, aliasTransferencia: ALIAS })
        .expect(400);
      expect(fieldErrors(res.body).map((e) => e.field)).toEqual(['costoInscripcion']);
      expect(create).not.toHaveBeenCalled();
    });

    it.each(['abcde', 'mi alias', 'año.torneo', 'mi_alias', '1'.repeat(21), '1'.repeat(23)])(
      'alias %j: 400 con el mensaje de formato',
      async (aliasTransferencia) => {
        const res = await request(app.getHttpServer())
          .post('/torneos')
          .set(as(ANA))
          .send({ ...alta, costoInscripcion: 5000, aliasTransferencia })
          .expect(400);
        expect(fieldErrors(res.body)).toEqual([
          {
            field: 'aliasTransferencia',
            message: 'Debe ser un alias (6 a 20 letras, números, punto o guion) o un CBU/CVU de 22 dígitos',
          },
        ]);
      },
    );

    it('costo sin alias y alias sin costo: 400 en el que falta', async () => {
      const sinAlias = await request(app.getHttpServer())
        .post('/torneos').set(as(ANA)).send({ ...alta, costoInscripcion: 5000 }).expect(400);
      expect(sinAlias.body).toMatchObject({
        statusCode: 400,
        message: 'Datos inválidos',
        errors: [{ field: 'aliasTransferencia', message: 'Es obligatorio si la inscripción tiene costo' }],
      });
      const sinCosto = await request(app.getHttpServer())
        .post('/torneos').set(as(ANA)).send({ ...alta, aliasTransferencia: ALIAS }).expect(400);
      expect(fieldErrors(sinCosto.body)).toEqual([
        { field: 'costoInscripcion', message: 'Es obligatorio si se indica un alias de transferencia' },
      ]);
    });

    it('d5: público con costo o alias: 400 "Solo para torneos privados" en cada uno', async () => {
      const res = await request(app.getHttpServer())
        .post('/torneos')
        .set(as(ANA))
        .send({ ...alta, visibilidad: 'publico', costoInscripcion: 5000, aliasTransferencia: ALIAS })
        .expect(400);
      expect(fieldErrors(res.body)).toEqual([
        { field: 'costoInscripcion', message: 'Solo para torneos privados' },
        { field: 'aliasTransferencia', message: 'Solo para torneos privados' },
      ]);
    });
  });

  describe('PATCH /torneos/:torneoId', () => {
    const patch = (body: object, user = ANA) =>
      request(app.getHttpServer()).patch(`/torneos/${TORNEO}`).set(as(user)).send(body);

    it('d8: cambia el monto con participantes y jugados; conserva el alias', async () => {
      const res = await patch({ costoInscripcion: 8000 }).expect(200);
      expect(res.body).toMatchObject({ costoInscripcion: 8000, aliasTransferencia: ALIAS });
      expect(usage).not.toHaveBeenCalled();
    });

    it('d4: { costoInscripcion: null } solo es un body válido y vacía el alias', async () => {
      const res = await patch({ costoInscripcion: null }).expect(200);
      expect(res.body).toMatchObject({ costoInscripcion: null, aliasTransferencia: null });
      expect(update.mock.calls[0][0]).toMatchObject({ entryFee: null, transferAlias: null });
    });

    it('costo null con alias, o borrar solo el alias: 400', async () => {
      expect(fieldErrors((await patch({ costoInscripcion: null, aliasTransferencia: 'x.y.z.w' }).expect(400)).body)).toEqual([
        { field: 'costoInscripcion', message: 'Es obligatorio si se indica un alias de transferencia' },
      ]);
      expect(fieldErrors((await patch({ aliasTransferencia: null }).expect(400)).body)).toEqual([
        { field: 'aliasTransferencia', message: 'Es obligatorio si la inscripción tiene costo' },
      ]);
      expect(update).not.toHaveBeenCalled();
    });

    it('d6: a público vacía costo, alias y token', async () => {
      const res = await patch({ visibilidad: 'publico' }).expect(200);
      expect(res.body).toMatchObject({ visibilidad: 'publico', costoInscripcion: null, aliasTransferencia: null });
      expect(update.mock.calls[0][0]).toMatchObject({ entryFee: null, transferAlias: null, invitationToken: null });
    });

    it('d5: a público con costo es 400; con costo null pasa', async () => {
      expect(fieldErrors((await patch({ visibilidad: 'publico', costoInscripcion: 5000 }).expect(400)).body)).toEqual([
        { field: 'costoInscripcion', message: 'Solo para torneos privados' },
      ]);
      await patch({ visibilidad: 'publico', costoInscripcion: null }).expect(200);
    });

    it('público: 400 en los dos; a privado con CBU en el mismo PATCH: 200', async () => {
      stored = tournament('publico', null, null);
      expect(
        fieldErrors((await patch({ costoInscripcion: 1000, aliasTransferencia: 'a.b.c.d' }).expect(400)).body).map((e) => e.field),
      ).toEqual(['costoInscripcion', 'aliasTransferencia']);
      const res = await patch({
        visibilidad: 'privado', costoInscripcion: 2000, aliasTransferencia: '0000003100010000000001',
      }).expect(200);
      expect(res.body).toMatchObject({ costoInscripcion: 2000, aliasTransferencia: '0000003100010000000001' });
    });

    it('otro ADMIN: 403; finalizado: 409 (antes del 400)', async () => {
      await patch({ aliasTransferencia: null }, BETO).expect(403);
      stored = stored.with({ status: 'finalizado' });
      await patch({ aliasTransferencia: null }).expect(409);
    });

    it('formato inválido en el PATCH: 400 del DTO', async () => {
      expect(fieldErrors((await patch({ costoInscripcion: 0 }).expect(400)).body).map((e) => e.field)).toEqual([
        'costoInscripcion',
      ]);
      expect(fieldErrors((await patch({ aliasTransferencia: 'x' }).expect(400)).body).map((e) => e.field)).toEqual([
        'aliasTransferencia',
      ]);
    });
  });

  describe('GET /torneos según quién lee', () => {
    const list = (user?: string, query = '') => {
      const req = request(app.getHttpServer()).get(`/torneos${query}`);
      return user ? req.set(as(user)) : req;
    };
    const page = (...items: TournamentCard[]) => ({ items, total: items.length, page: 1, limit: 12 });

    it('d11: anónimo, token inválido o cambio de contraseña pendiente: la reducida no trae las claves ni el alias', async () => {
      search.mockResolvedValue(page(card({})));
      for (const res of [await list().expect(200), await list('basura').expect(200), await list(MUST).expect(200)]) {
        expect(res.body.data[0]).toEqual(RESTRICTED);
        expect(JSON.stringify(res.body)).not.toContain(ALIAS);
      }
    });

    it('d16: con sesión y no miembro (cualquier rol): la reducida suma costo y alias', async () => {
      search.mockResolvedValue(page(card({}), card({ entryFee: null, transferAlias: null })));
      for (const user of [JUGADOR, BETO, SUPER, ROOT]) {
        const res = await list(user).expect(200);
        expect(res.body.data).toEqual([
          { ...RESTRICTED, costoInscripcion: 5000, aliasTransferencia: ALIAS },
          { ...RESTRICTED, costoInscripcion: null, aliasTransferencia: null },
        ]);
      }
    });

    it('miembro y SADMIN con todos=true: tarjeta completa con los dos campos', async () => {
      search.mockResolvedValue(page(card({ viewerIsMember: true })));
      const member = await list(JUGADOR, '?soloMisTorneos=true').expect(200);
      expect(member.body.data[0]).toMatchObject({ organizadorId: ANA, costoInscripcion: 5000, aliasTransferencia: ALIAS });
      search.mockResolvedValue(page(card({})));
      const all = await list(ROOT, '?todos=true').expect(200);
      expect(all.body.data[0]).toMatchObject({ organizadorId: ANA, costoInscripcion: 5000, aliasTransferencia: ALIAS });
    });

    it('la respuesta depende de la sesión: private, no-cache y Vary por Authorization y Cookie', async () => {
      search.mockResolvedValue(page(card({})));
      for (const res of [await list().expect(200), await list(JUGADOR).expect(200)]) {
        expect(res.headers['cache-control']).toBe('private, no-cache');
        expect(res.headers.vary).toMatch(/Authorization/);
        expect(res.headers.vary).toMatch(/Cookie/);
      }
    });

    it('un público sale completo con null/null, también para un anónimo', async () => {
      search.mockResolvedValue(page(card({ visibility: 'publico', entryFee: null, transferAlias: null })));
      const res = await list().expect(200);
      expect(res.body.data[0]).toMatchObject({ visibilidad: 'publico', costoInscripcion: null, aliasTransferencia: null });
    });
  });
});
