import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { type AuthRequest } from './auth-request.js';

const ALLOWED_WHILE_PASSWORD_CHANGE = new Set([
  'GET /auth/me',
  'POST /auth/change-password',
  'POST /auth/logout',
]);

@Injectable()
export class MustChangePasswordGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthRequest>();

    if (!request.auth?.user.mustChangePassword) {
      return true;
    }

    const path = (request.originalUrl || request.path || request.url || '').split('?')[0];
    if (ALLOWED_WHILE_PASSWORD_CHANGE.has(`${request.method} ${path}`)) {
      return true;
    }

    throw new ForbiddenException(
      'Debes cambiar la contraseña antes de continuar',
    );
  }
}
