import { describe, expect, it, vi } from 'vitest';
import { ListJoinRequestsQueryDto } from './dto/list-join-requests.query.dto.js';
import { TournamentJoinRequest } from '../domain/tournament-join-request/tournamentJoinRequest.js';
import { ROLES_KEY } from '../auth/roles.decorator.js';
import { type AuthRequest } from '../auth/auth-request.js';
import { Tournament } from '../domain/tournament/tournament.js';
import { TorneosController } from './torneos.controller.js';

const ID = '3f8c1c1e-6a52-4d0e-9c0b-1f2a3b4c5d6e';
const USER = '11111111-1111-4111-8111-111111111111';
const TOURNAMENT_ID_FOR_STANDINGS = '99999999-9999-4999-8999-999999999999';
const NOW = new Date('2026-11-07T12:00:00.000Z');
const SPORT = '55555555-5555-4555-8555-555555555555';
const TOURNAMENT = new Tournament(
  ID as never,
  USER as never,
  SPORT as never,
  null,
  'Copa',
  3,
  'liga',
  'privado',
  null,
  null,
  null,
  'puntos_aciertos_fecha',
  0,
  'secreto',
);

function setup(joinResult: unknown = { outcome: 'joined' }) {
  const join = { execute: vi.fn().mockResolvedValue(joinResult) };
  const list = { execute: vi.fn().mockResolvedValue({ items: [], total: 0, page: 2, limit: 5 }) };
  const resolve = {
    execute: vi
      .fn()
      .mockImplementation(
        async (_a, id, estado) =>
          new TournamentJoinRequest(
            id,
            ID as never,
            USER as never,
            estado,
            NOW,
            NOW,
            USER as never,
          ),
      ),
  };
  const generate = { execute: vi.fn().mockResolvedValue({ token: 'abc' }) };
  const resolveLink = {
    execute: vi
      .fn()
      .mockResolvedValue({
        tournamentId: ID,
        name: 'Copa',
        visibility: 'privado',
      }),
  };
  const create = { execute: vi.fn().mockResolvedValue(TOURNAMENT) };
  const update = { execute: vi.fn().mockResolvedValue(TOURNAMENT) };
  const SUMMARY = {
    userId: USER,
    email: 'a@b.com',
    name: 'Ana',
    lastName: null,
    assignedAt: NOW,
  };
  const assign = { execute: vi.fn().mockResolvedValue(SUMMARY) };
  const remove = { execute: vi.fn().mockResolvedValue(undefined) };
  const listSup = { execute: vi.fn().mockResolvedValue([SUMMARY]) };
  const listAll = {
    execute: vi.fn().mockResolvedValue({
      items: [
        {
          kind: 'full',
          card: {
            id: TOURNAMENT.id,
            organizerId: TOURNAMENT.organizerId,
            sportId: TOURNAMENT.sportId,
            templateId: TOURNAMENT.templateId,
            name: TOURNAMENT.name,
            description: TOURNAMENT.description,
            roundCount: TOURNAMENT.roundCount,
            format: TOURNAMENT.format,
            visibility: TOURNAMENT.visibility,
            city: TOURNAMENT.city,
            venue: TOURNAMENT.venue,
            predictionDeadline: TOURNAMENT.predictionDeadline,
            tieBreakCriterion: TOURNAMENT.tieBreakCriterion,
            prizePlaces: TOURNAMENT.prizePlaces,
            sportName: 'Fútbol',
            participantCount: 2,
            viewerIsMember: true,
          },
        },
      ],
      total: 1,
      page: 1,
      limit: 12,
    }),
  };
  const listStandings = {
    execute: vi.fn().mockResolvedValue({
      items: [
        {
          position: 1,
          user: { id: USER, firstName: 'Ana', lastName: null },
          points: 9,
          exactHits: 2,
          winnerHits: 3,
          evaluated: 4,
          receivesPrize: true,
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
    }),
  };
  const controller = new TorneosController(
    join as never,
    list as never,
    resolve as never,
    generate as never,
    resolveLink as never,
    create as never,
    update as never,
    assign as never,
    remove as never,
    listSup as never,
    listAll as never,
    listStandings as never,
  );
  const request = {
    auth: { user: { id: USER }, roles: ['JUGADOR'] },
  } as unknown as AuthRequest;
  return {
    controller,
    listAll,
    listStandings,
    join,
    list,
    resolve,
    generate,
    resolveLink,
    create,
    update,
    assign,
    remove,
    listSup,
    request,
  };
}

describe('TorneosController', () => {
  it('listar mapea la query, pasa el actor y responde { data, meta } sin token', async () => {
    const { controller, listAll, request } = setup();
    const result = await controller.listar(
      {
        page: 1,
        limit: 12,
        busqueda: 'copa',
        deporteId: SPORT,
        tipo: 'privado',
        soloMisTorneos: true,
      },
      request,
    );
    expect(listAll.execute).toHaveBeenCalledWith(
      { userId: USER, roles: ['JUGADOR'] },
      {
        page: 1,
        limit: 12,
        search: 'copa',
        sportId: SPORT,
        visibility: 'privado',
        onlyMine: true,
        all: false,
      },
    );
    expect(result.meta).toEqual({
      page: 1,
      limit: 12,
      total: 1,
      totalPages: 1,
    });
    expect(result.data[0]).toMatchObject({
      deporteNombre: 'Fútbol',
      cantidadParticipantes: 2,
    });
    expect(JSON.stringify(result)).not.toContain('secreto');
  });

  it('listar sin sesión pasa actor null', async () => {
    const { controller, listAll } = setup();
    await controller.listar({ page: 1, limit: 12 }, {} as AuthRequest);
    expect(listAll.execute).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ onlyMine: false, all: false }),
    );
  });

  it('posiciones mapea la query, pasa el actor y responde { data, meta } sin email', async () => {
    const { controller, listStandings, request } = setup();
    const result = await controller.posiciones(
      TOURNAMENT_ID_FOR_STANDINGS,
      { page: 1, limit: 20, busqueda: 'ana' },
      request,
    );
    expect(listStandings.execute).toHaveBeenCalledWith(
      { userId: USER, roles: ['JUGADOR'] },
      TOURNAMENT_ID_FOR_STANDINGS,
      { page: 1, limit: 20, search: 'ana' },
    );
    expect(result).toEqual({
      data: [
        {
          posicion: 1,
          usuario: { id: USER, nombre: 'Ana', apellido: null },
          puntos: 9,
          aciertosExactos: 2,
          aciertosGanador: 3,
          pronosticosEvaluados: 4,
          recibePremio: true,
        },
      ],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
  });

  it('posiciones sin sesión pasa actor null', async () => {
    const { controller, listStandings } = setup();
    await controller.posiciones(TOURNAMENT_ID_FOR_STANDINGS, { page: 1, limit: 20 }, {} as AuthRequest);
    expect(listStandings.execute).toHaveBeenCalledWith(null, TOURNAMENT_ID_FOR_STANDINGS, expect.anything());
  });

  it('crear delega con el actor, convierte la fecha y no expone el token', async () => {
    const { controller, create, request } = setup();
    const result = await controller.crear(
      {
        nombre: 'Copa',
        deporteId: SPORT,
        formato: 'liga',
        visibilidad: 'privado',
        cantidadRondas: 3,
        fechaLimitePronosticos: '2027-01-01T00:00:00Z',
      },
      request,
    );

    expect(create.execute).toHaveBeenCalledWith(
      { userId: USER, roles: ['JUGADOR'] },
      expect.objectContaining({
        name: 'Copa',
        sportId: SPORT,
        templateId: null,
        roundCount: 3,
        predictionDeadline: new Date('2027-01-01T00:00:00Z'),
      }),
    );
    expect(result).toMatchObject({
      id: ID,
      organizadorId: USER,
      nombre: 'Copa',
    });
    expect(result).not.toHaveProperty('invitationToken');
    expect(JSON.stringify(result)).not.toContain('secreto');
  });

  it('gestionar pasa plantillaId como templateId (uuid, null o no enviado)', async () => {
    const { controller, update, request } = setup();
    await controller.gestionar(ID, { plantillaId: null }, request);
    expect(update.execute).toHaveBeenLastCalledWith(
      expect.anything(), ID, expect.objectContaining({ templateId: null }),
    );
    await controller.gestionar(ID, { nombre: 'X' }, request);
    expect(update.execute).toHaveBeenLastCalledWith(
      expect.anything(), ID, expect.objectContaining({ templateId: undefined }),
    );
  });

  it('gestionar delega con el actor y distingue null de no enviado', async () => {
    const { controller, update, request } = setup();
    const result = await controller.gestionar(
      ID,
      { ciudad: null, nombre: 'Nuevo' },
      request,
    );

    expect(update.execute).toHaveBeenCalledWith(
      { userId: USER, roles: ['JUGADOR'] },
      ID,
      expect.objectContaining({
        city: null,
        name: 'Nuevo',
        venue: undefined,
        predictionDeadline: undefined,
      }),
    );
    expect(result).toMatchObject({ id: ID });
  });

  it.each([
    ['crear', ['ADMIN']],
    ['gestionar', ['ADMIN']],
    ['unirse', ['JUGADOR']],
    ['solicitudes', ['ADMIN', 'SUPERVISOR']],
    ['aceptar', ['ADMIN', 'SUPERVISOR']],
    ['rechazar', ['ADMIN', 'SUPERVISOR']],
    ['generarInvitacion', ['ADMIN']],
    ['asignarSupervisor', ['ADMIN']],
    ['quitarSupervisor', ['ADMIN']],
    ['supervisores', ['ADMIN', 'SUPERVISOR']],
  ] as const)(
    '%s exige %j (SADMIN pasa siempre por el guard)',
    (handler, esperado) => {
      const roles = Reflect.getMetadata(
        ROLES_KEY,
        TorneosController.prototype[handler],
      );
      expect(roles).toEqual(esperado);
    },
  );

  it.each(['crear', 'gestionar'] as const)(
    '%s no admite SUPERVISOR',
    (handler) => {
      const roles = Reflect.getMetadata(
        ROLES_KEY,
        TorneosController.prototype[handler],
      );
      expect(roles).not.toContain('SUPERVISOR');
    },
  );

  it('unirse a un torneo público responde ingresado sin cambiar el status', async () => {
    const { controller, join, request } = setup();
    const response = { status: vi.fn() };

    const result = await controller.unirse(ID, request, response as never);

    expect(result).toEqual({ resultado: 'ingresado' });
    expect(join.execute).toHaveBeenCalledWith({
      userId: USER,
      tournamentId: ID,
    });
    expect(response.status).not.toHaveBeenCalled();
  });

  it('unirse a un torneo privado responde 202 con la solicitud pendiente', async () => {
    const pending = new TournamentJoinRequest(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' as never,
      ID as never,
      USER as never,
      'pendiente',
      NOW,
      null,
      null,
    );
    const { controller, request } = setup({
      outcome: 'requested',
      request: pending,
    });
    const response = { status: vi.fn() };

    const result = await controller.unirse(ID, request, response as never);

    expect(response.status).toHaveBeenCalledWith(202);
    expect(result).toMatchObject({
      resultado: 'solicitud_pendiente',
      solicitud: { estado: 'pendiente', resueltaEn: null, resueltaPor: null },
    });
  });

  it('aceptar y rechazar delegan en el caso de uso con el actor y la decisión', async () => {
    const { controller, resolve, request } = setup();

    await expect(controller.aceptar(ID, request)).resolves.toMatchObject({
      estado: 'aceptada',
    });
    await controller.rechazar(ID, request);

    expect(resolve.execute).toHaveBeenNthCalledWith(
      1,
      { userId: USER, roles: ['JUGADOR'] },
      ID,
      'aceptada',
    );
    expect(resolve.execute).toHaveBeenNthCalledWith(
      2,
      { userId: USER, roles: ['JUGADOR'] },
      ID,
      'rechazada',
    );
  });

  it('asignarSupervisor delega con el actor y responde con el supervisor asignado', async () => {
    const { controller, assign, request } = setup();

    const result = await controller.asignarSupervisor(
      ID,
      { usuarioId: USER },
      request,
    );

    expect(assign.execute).toHaveBeenCalledWith(
      { userId: USER, roles: ['JUGADOR'] },
      ID,
      USER,
    );
    expect(result).toEqual({
      usuarioId: USER,
      email: 'a@b.com',
      nombre: 'Ana',
      apellido: null,
      asignadoEn: NOW.toISOString(),
      torneoId: ID,
    });
  });

  it('quitarSupervisor responde 204 y delega', async () => {
    const { controller, remove, request } = setup();

    await expect(
      controller.quitarSupervisor(ID, USER, request),
    ).resolves.toBeUndefined();
    expect(remove.execute).toHaveBeenCalledWith(
      { userId: USER, roles: ['JUGADOR'] },
      ID,
      USER,
    );
    expect(
      Reflect.getMetadata(
        '__httpCode__',
        TorneosController.prototype.quitarSupervisor,
      ),
    ).toBe(204);
  });

  it('supervisores lista sin torneoId', async () => {
    const { controller, listSup, request } = setup();

    const result = await controller.supervisores(ID, request);

    expect(listSup.execute).toHaveBeenCalledWith(
      { userId: USER, roles: ['JUGADOR'] },
      ID,
    );
    expect(result).toEqual([
      {
        usuarioId: USER,
        email: 'a@b.com',
        nombre: 'Ana',
        apellido: null,
        asignadoEn: NOW.toISOString(),
      },
    ]);
  });

  it('solicitudes pagina con el actor, el estado y la búsqueda, y responde { data, meta }', async () => {
    const { controller, list, request } = setup();
    const query = Object.assign(new ListJoinRequestsQueryDto(), {
      page: 2,
      limit: 5,
      estado: 'pendiente' as const,
      busqueda: 'ana',
    });

    await expect(controller.solicitudes(ID, query, request)).resolves.toEqual({
      data: [],
      meta: { page: 2, limit: 5, total: 0, totalPages: 0 },
    });
    expect(list.execute).toHaveBeenCalledWith(
      { userId: USER, roles: ['JUGADOR'] },
      ID,
      { page: 2, limit: 5, status: 'pendiente', search: 'ana' },
    );
  });

  it('generarInvitacion delega con el actor y devuelve token y ruta', async () => {
    const { controller, generate, request } = setup();
    await expect(controller.generarInvitacion(ID, request)).resolves.toEqual({
      token: 'abc',
      ruta: '/torneos/invitacion/abc',
    });
    expect(generate.execute).toHaveBeenCalledWith(
      { userId: USER, roles: ['JUGADOR'] },
      ID,
    );
  });

  it('generarInvitacion no admite SUPERVISOR', () => {
    const roles = Reflect.getMetadata(
      ROLES_KEY,
      TorneosController.prototype.generarInvitacion,
    );
    expect(roles).not.toContain('SUPERVISOR');
  });

  it('resolverInvitacion no exige rol y devuelve a dónde redirigir sin sumar al usuario', async () => {
    const { controller, join, resolveLink } = setup();
    expect(
      Reflect.getMetadata(
        ROLES_KEY,
        TorneosController.prototype.resolverInvitacion,
      ),
    ).toBeUndefined();
    await expect(controller.resolverInvitacion('abc')).resolves.toEqual({
      torneoId: ID,
      nombre: 'Copa',
      redirigirA: `/torneos/${ID}`,
    });
    expect(resolveLink.execute).toHaveBeenCalledWith('abc');
    expect(join.execute).not.toHaveBeenCalled();
  });
});
