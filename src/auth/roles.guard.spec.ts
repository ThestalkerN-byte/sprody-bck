import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'crypto';
import { User } from '../domain/abstract/users/user.js';
import type { AuthRequest } from './auth-request.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { ROLES_KEY } from './roles.decorator.js';
import { RolesGuard } from './roles.guard.js';

describe('RolesGuard', () => {
  const user = new User(
    randomUUID(), 'Ana', 'ana@sprody.test', 'hash', true, false, null,
    'Lopez', null, null, null, null,
  );

  function run(
    metadata: { roles?: string[]; isPublic?: boolean },
    userRoles?: string[],
  ): boolean {
    const reflector = new Reflector();
    vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: unknown) =>
      key === ROLES_KEY ? metadata.roles : key === IS_PUBLIC_KEY ? metadata.isPublic : undefined,
    );
    const guard = new RolesGuard(reflector);
    const request: Partial<AuthRequest> = userRoles ? { auth: { user, roles: userRoles } } : {};
    return guard.canActivate(context(request));
  }

  it('permite un rol requerido', () => {
    expect(run({ roles: ['ADMIN'] }, ['ADMIN'])).toBe(true);
  });

  it('SADMIN pasa cualquier @Roles aunque no figure en la lista', () => {
    expect(run({ roles: ['ADMIN'] }, ['SADMIN'])).toBe(true);
    expect(run({ roles: ['SUPERVISOR', 'JUGADOR'] }, ['SADMIN'])).toBe(true);
  });

  it('SUPERVISOR no pasa una ruta solo de ADMIN', () => {
    expect(() => run({ roles: ['ADMIN'] }, ['SUPERVISOR'])).toThrow(ForbiddenException);
  });

  it('rechaza si falta el rol', () => {
    expect(() => run({ roles: ['ADMIN'] }, ['JUGADOR'])).toThrow(ForbiddenException);
  });

  it('permite sin metadata o con lista vacía', () => {
    expect(run({}, ['JUGADOR'])).toBe(true);
    expect(run({ roles: [] }, ['JUGADOR'])).toBe(true);
  });

  it('permite rutas públicas', () => {
    expect(run({ roles: ['ADMIN'], isPublic: true })).toBe(true);
  });

  it('rechaza con 401 sin autenticación', () => {
    expect(() => run({ roles: ['ADMIN'] })).toThrow(UnauthorizedException);
  });

  it('permite si alguno de varios roles coincide', () => {
    expect(run({ roles: ['ADMIN', 'SUPERVISOR'] }, ['JUGADOR', 'SUPERVISOR'])).toBe(true);
  });
});

function context(request: Partial<AuthRequest>): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}
