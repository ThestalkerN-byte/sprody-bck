import { ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { ExecutionContext } from '@nestjs/core';
import { User } from '../domain/abstract/users/user.js';
import type { AuthRequest } from './auth-request.js';
import { MustChangePasswordGuard } from './must-change-password.guard.js';

describe('MustChangePasswordGuard', () => {
  const guard = new MustChangePasswordGuard();
  const user = new User(
    randomUUID(),
    'Ana',
    'ana@sprody.test',
    'hash',
    true,
    true,
    null,
    'Lopez',
    null,
    null,
    null,
    null,
  );

  it('deja cambiar la clave, ver la sesión y salir', () => {
    expect(allowed('POST', '/auth/change-password')).toBe(true);
    expect(allowed('POST', '/auth/logout')).toBe(true);
    expect(allowed('GET', '/auth/me')).toBe(true);
  });

  it('bloquea el resto hasta cambiar la contraseña', () => {
    expect(() => allowed('GET', '/geo/paises')).toThrow(ForbiddenException);
  });

  function allowed(method: string, path: string): boolean {
    return guard.canActivate(context({ method, path, auth: { user, roles: ['jugador'] } }));
  }
});

function context(request: Partial<AuthRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as ExecutionContext;
}
