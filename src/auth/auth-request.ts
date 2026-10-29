import type { Request } from 'express';
import { UnauthorizedException } from '@nestjs/common';
import { User } from '../domain/abstract/users/user.js';

export interface AuthContext {
  user: User;
  roles: string[];
}

export type AuthRequest = Request & {
  auth?: AuthContext;
  cookies?: Record<string, string | undefined>;
};

export function requireAuth(request: AuthRequest): AuthContext {
  if (!request.auth) {
    throw new UnauthorizedException('Debes iniciar sesión');
  }

  return request.auth;
}
