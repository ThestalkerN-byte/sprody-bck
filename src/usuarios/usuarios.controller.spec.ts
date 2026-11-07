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
    const controller = new UsuariosController({ execute } as never);
    const request = { auth: { user: { id: ME }, roles: ['SADMIN'] } } as unknown as AuthRequest;

    const body = await controller.actualizarRoles(TARGET, { roles: ['ADMIN'] }, request);

    expect(execute).toHaveBeenCalledWith({ userId: ME, roles: ['SADMIN'] }, TARGET, ['ADMIN']);
    expect(body).toEqual({ id: TARGET, email: 'a@b.com', roles: ['ADMIN'] });
  });
});
