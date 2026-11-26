import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { ROLES_KEY } from '../auth/roles.decorator.js';
import { type AuthRequest } from '../auth/auth-request.js';
import { UsuariosController } from './usuarios.controller.js';

const ME = '11111111-1111-4111-8111-111111111111';
const TARGET = '22222222-2222-4222-8222-222222222222';

describe('UsuariosController', () => {
  it('actualizarRoles exige SADMIN', () => {
    expect(Reflect.getMetadata(ROLES_KEY, UsuariosController.prototype.actualizarRoles)).toEqual(['SADMIN']);
  });

  it('delega con el actor y responde {id, email, roles}', async () => {
    const execute = vi.fn().mockResolvedValue({
      user: { id: TARGET, email: 'a@b.com', passwordHash: 'secreto' },
      roles: ['ADMIN'],
    });
    const controller = new UsuariosController({ execute } as never, {} as never, {} as never);
    const request = { auth: { user: { id: ME }, roles: ['SADMIN'] } } as unknown as AuthRequest;

    const body = await controller.actualizarRoles(TARGET, { roles: ['ADMIN'] }, request);

    expect(execute).toHaveBeenCalledWith({ userId: ME, roles: ['SADMIN'] }, TARGET, ['ADMIN']);
    expect(body).toEqual({ id: TARGET, email: 'a@b.com', roles: ['ADMIN'] });
  });

  it('actualizarPerfil no tiene metadata de roles (el chequeo vive en el caso de uso)', () => {
    expect(Reflect.getMetadata(ROLES_KEY, UsuariosController.prototype.actualizarPerfil)).toBeUndefined();
  });

  it('actualizarPerfil delega con el actor y responde el formato público', async () => {
    const execute = vi.fn().mockResolvedValue({
      user: {
        id: ME, name: 'Lu', lastName: 'Paz', email: 'a@b.com', passwordHash: 'secreto',
        birthDate: new Date('1990-05-17T00:00:00.000Z'), countryId: 1, provinceId: 2, cityId: 3,
        mustChangePassword: false,
      },
      roles: ['JUGADOR'],
    });
    const controller = new UsuariosController({} as never, { execute } as never, {} as never);
    const request = { auth: { user: { id: ME }, roles: ['JUGADOR'] } } as unknown as AuthRequest;

    const body = await controller.actualizarPerfil(ME, { nombre: 'Lu' }, request);

    expect(execute).toHaveBeenCalledWith({ userId: ME, roles: ['JUGADOR'] }, ME, { nombre: 'Lu' });
    expect(body).toEqual({
      id: ME, nombre: 'Lu', apellido: 'Paz', email: 'a@b.com', fechaNacimiento: '1990-05-17',
      paisId: 1, provinciaId: 2, ciudadId: 3, roles: ['JUGADOR'], mustChangePassword: false,
    });
  });

  it('buscar exige ADMIN (SADMIN pasa por el guard), 30/min y cupo diario de 300', () => {
    const handler = UsuariosController.prototype.buscar;
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(30);
    expect(Reflect.getMetadata('THROTTLER:LIMITdiario', handler)).toBe(300);
    expect(Reflect.getMetadata('sprody:cupo-diario', handler)).toBe(true);
  });

  it('buscar delega con el actor y responde {items, limit, hayMas}', async () => {
    const execute = vi.fn().mockResolvedValue({ mode: 'restricted', items: [], limit: 10, hasMore: false });
    const controller = new UsuariosController({} as never, {} as never, { execute } as never);
    const request = { auth: { user: { id: ME }, roles: ['ADMIN'] } } as unknown as AuthRequest;

    const body = await controller.buscar({ busqueda: 'ana', limit: 10 }, request);

    expect(execute).toHaveBeenCalledWith({ userId: ME, roles: ['ADMIN'] }, { text: 'ana', limit: 10 });
    expect(body).toEqual({ items: [], limit: 10, hayMas: false });
  });
});
