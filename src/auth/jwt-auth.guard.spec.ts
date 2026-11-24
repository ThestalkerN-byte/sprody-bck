import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { User } from '../domain/abstract/users/user.js';
import type { AuthRequest } from './auth-request.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { IS_OPTIONAL_AUTH_KEY } from './optional-auth.decorator.js';

const user = new User(
  randomUUID(), 'Ana', 'ana@sprody.test', 'hash', true, false, null,
  'Lopez', null, null, null, null,
);

function setup(optional: boolean, verify: () => unknown, current: User = user) {
  const reflector = new Reflector();
  vi.spyOn(reflector, 'getAllAndOverride').mockImplementation((key: unknown) =>
    key === IS_OPTIONAL_AUTH_KEY ? optional : undefined,
  );
  const tokens = { verifyAccess: vi.fn(verify) };
  const users = { findById: vi.fn().mockResolvedValue(current) };
  const roles = { findNamesByUserId: vi.fn().mockResolvedValue(['JUGADOR']) };
  const guard = new JwtAuthGuard(reflector, tokens as never, users as never, roles as never);
  return guard;
}

function ctx(request: Partial<AuthRequest>): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const okPayload = () => ({ sub: user.id, passwordUpdatedAt: null });
const bad = () => {
  throw new Error('jwt expired');
};

describe('JwtAuthGuard con @OptionalAuth', () => {
  it('sin token deja pasar como anónimo', async () => {
    const request: Partial<AuthRequest> = { headers: {} };
    expect(await setup(true, okPayload).canActivate(ctx(request))).toBe(true);
    expect(request.auth).toBeUndefined();
  });

  it('con token válido carga la sesión', async () => {
    const request: Partial<AuthRequest> = { headers: { authorization: 'Bearer abc' } };
    expect(await setup(true, okPayload).canActivate(ctx(request))).toBe(true);
    expect(request.auth?.roles).toEqual(['JUGADOR']);
  });

  it('con token inválido o vencido sigue como anónimo', async () => {
    const request: Partial<AuthRequest> = { headers: { authorization: 'Bearer abc' } };
    expect(await setup(true, bad).canActivate(ctx(request))).toBe(true);
    expect(request.auth).toBeUndefined();
  });

  it('sin @OptionalAuth el token inválido sigue siendo 401', async () => {
    const request: Partial<AuthRequest> = { headers: { authorization: 'Bearer abc' } };
    await expect(setup(false, bad).canActivate(ctx(request))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('con @OptionalAuth, un usuario que debe cambiar la contraseña se trata como anónimo', async () => {
    const pending = new User(
      user.id, 'Ana', 'ana@sprody.test', 'hash', true, true, null,
      'Lopez', null, null, null, null,
    );
    const request: Partial<AuthRequest> = { headers: { authorization: 'Bearer abc' } };
    expect(await setup(true, okPayload, pending).canActivate(ctx(request))).toBe(true);
    expect(request.auth).toBeUndefined();
  });

  it('sin @OptionalAuth, ese usuario conserva la sesión (lo frena MustChangePasswordGuard)', async () => {
    const pending = new User(
      user.id, 'Ana', 'ana@sprody.test', 'hash', true, true, null,
      'Lopez', null, null, null, null,
    );
    const request: Partial<AuthRequest> = { headers: { authorization: 'Bearer abc' } };
    expect(await setup(false, okPayload, pending).canActivate(ctx(request))).toBe(true);
    expect(request.auth?.user.mustChangePassword).toBe(true);
  });
});
