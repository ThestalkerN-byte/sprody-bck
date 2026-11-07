import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TokenIssuer } from '../domain/auth/token-issuer.js';
import { RoleRepository } from '../domain/auth/role.repository.js';
import { UserRepository } from '../domain/auth/user.repository.js';
import {
  ACCESS_COOKIE,
} from '../infrastructure/security/auth-cookie.writer.js';
import { type AuthRequest } from './auth-request.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenIssuer,
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = readAccessToken(request);

    if (!token) {
      throw new UnauthorizedException('Debes iniciar sesión');
    }

    let payload: ReturnType<TokenIssuer['verifyAccess']>;
    try {
      payload = this.tokens.verifyAccess(token);
    } catch {
      throw new UnauthorizedException('Debes iniciar sesión');
    }

    const user = await this.users.findById(payload.sub);
    const passwordUpdatedAt = user?.passwordUpdatedAt?.toISOString() ?? null;
    if (!user || !user.active || payload.passwordUpdatedAt !== passwordUpdatedAt) {
      throw new UnauthorizedException('Debes iniciar sesión');
    }

    request.auth = {
      user,
      roles: await this.roles.findNamesByUserId(user.id),
    };
    return true;
  }
}

function readAccessToken(request: AuthRequest): string | null {
  const header = request.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token) {
      return token;
    }
  }

  const cookie = request.cookies?.[ACCESS_COOKIE];
  return typeof cookie === 'string' && cookie ? cookie : null;
}
