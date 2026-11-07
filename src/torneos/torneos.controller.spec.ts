import { NotImplementedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { TournamentJoinRequest } from '../domain/tournament-join-request/tournamentJoinRequest.js';
import { ROLES_KEY } from '../auth/roles.decorator.js';
import { type AuthRequest } from '../auth/auth-request.js';
import { TorneosController } from './torneos.controller.js';

const ID = '3f8c1c1e-6a52-4d0e-9c0b-1f2a3b4c5d6e';
const USER = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-11-07T12:00:00.000Z');

function setup(joinResult: unknown = { outcome: 'joined' }) {
  const join = { execute: vi.fn().mockResolvedValue(joinResult) };
  const list = { execute: vi.fn().mockResolvedValue([]) };
  const resolve = {
    execute: vi.fn().mockImplementation(async (_a, id, estado) =>
      new TournamentJoinRequest(id, ID as never, USER as never, estado, NOW, NOW, USER as never),
    ),
  };
  const generate = { execute: vi.fn().mockResolvedValue({ token: 'abc' }) };
  const resolveLink = {
    execute: vi.fn().mockResolvedValue({ tournamentId: ID, name: 'Copa', visibility: 'privado' }),
  };
  const controller = new TorneosController(
    join as never, list as never, resolve as never, generate as never, resolveLink as never,
  );
  const request = { auth: { user: { id: USER }, roles: ['JUGADOR'] } } as unknown as AuthRequest;
  return { controller, join, list, resolve, generate, resolveLink, request };
}

describe('TorneosController', () => {
  it('crear y gestionar responden 501', () => {
    const { controller } = setup();
    expect(() => controller.crear()).toThrow(NotImplementedException);
    expect(() => controller.gestionar(ID)).toThrow(NotImplementedException);
  });

  it.each([
    ['crear', ['ADMIN']],
    ['gestionar', ['ADMIN']],
    ['unirse', ['JUGADOR']],
    ['solicitudes', ['ADMIN', 'SUPERVISOR']],
    ['aceptar', ['ADMIN', 'SUPERVISOR']],
    ['rechazar', ['ADMIN', 'SUPERVISOR']],
    ['generarInvitacion', ['ADMIN']],
  ] as const)('%s exige %j (SADMIN pasa siempre por el guard)', (handler, esperado) => {
    const roles = Reflect.getMetadata(ROLES_KEY, TorneosController.prototype[handler]);
    expect(roles).toEqual(esperado);
  });

  it.each(['crear', 'gestionar'] as const)('%s no admite SUPERVISOR', (handler) => {
    const roles = Reflect.getMetadata(ROLES_KEY, TorneosController.prototype[handler]);
    expect(roles).not.toContain('SUPERVISOR');
  });

  it('unirse a un torneo público responde ingresado sin cambiar el status', async () => {
    const { controller, join, request } = setup();
    const response = { status: vi.fn() };

    const result = await controller.unirse(ID, request, response as never);

    expect(result).toEqual({ resultado: 'ingresado' });
    expect(join.execute).toHaveBeenCalledWith({ userId: USER, tournamentId: ID });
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
    const { controller, request } = setup({ outcome: 'requested', request: pending });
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

    await expect(controller.aceptar(ID, request)).resolves.toMatchObject({ estado: 'aceptada' });
    await controller.rechazar(ID, request);

    expect(resolve.execute).toHaveBeenNthCalledWith(1, { userId: USER, roles: ['JUGADOR'] }, ID, 'aceptada');
    expect(resolve.execute).toHaveBeenNthCalledWith(2, { userId: USER, roles: ['JUGADOR'] }, ID, 'rechazada');
  });

  it('solicitudes lista con el actor y el filtro de estado', async () => {
    const { controller, list, request } = setup();

    await expect(controller.solicitudes(ID, 'pendiente', request)).resolves.toEqual([]);
    expect(list.execute).toHaveBeenCalledWith({ userId: USER, roles: ['JUGADOR'] }, ID, 'pendiente');
  });

  it('generarInvitacion delega con el actor y devuelve token y ruta', async () => {
    const { controller, generate, request } = setup();
    await expect(controller.generarInvitacion(ID, request)).resolves.toEqual({
      token: 'abc',
      ruta: '/torneos/invitacion/abc',
    });
    expect(generate.execute).toHaveBeenCalledWith({ userId: USER, roles: ['JUGADOR'] }, ID);
  });

  it('generarInvitacion no admite SUPERVISOR', () => {
    const roles = Reflect.getMetadata(ROLES_KEY, TorneosController.prototype.generarInvitacion);
    expect(roles).not.toContain('SUPERVISOR');
  });

  it('resolverInvitacion no exige rol y devuelve a dónde redirigir sin sumar al usuario', async () => {
    const { controller, join, resolveLink } = setup();
    expect(Reflect.getMetadata(ROLES_KEY, TorneosController.prototype.resolverInvitacion)).toBeUndefined();
    await expect(controller.resolverInvitacion('abc')).resolves.toEqual({
      torneoId: ID,
      nombre: 'Copa',
      redirigirA: `/torneos/${ID}`,
    });
    expect(resolveLink.execute).toHaveBeenCalledWith('abc');
    expect(join.execute).not.toHaveBeenCalled();
  });
});
