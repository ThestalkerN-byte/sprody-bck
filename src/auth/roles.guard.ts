import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type AuthRequest } from './auth-request.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';
import { ROLES_KEY, type RoleName } from './roles.decorator.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];

    const required = this.reflector.getAllAndOverride<RoleName[] | undefined>(ROLES_KEY, targets);
    if (!required || required.length === 0) {
      return true;
    }

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthRequest>();
    if (!request.auth) {
      throw new UnauthorizedException('Debes iniciar sesión');
    }

    // SADMIN es el rol superior: queda autorizado en cualquier ruta con @Roles.
    if (request.auth.roles.includes('SADMIN')) {
      return true;
    }

    if (!request.auth.roles.some((role) => (required as string[]).includes(role))) {
      throw new ForbiddenException('No tenés permiso para esta acción');
    }
    return true;
  }
}
