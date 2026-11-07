import { describe, expect, it, vi } from 'vitest';
import type { ArgumentsHost } from '@nestjs/common';
import {
  EmailAlreadyRegisteredError,
  InactiveAccountError,
  InvalidCredentialsError,
  InvalidResetLinkError,
  InvalidSessionError,
  NotAuthenticatedError,
  ValidationFailedError,
} from '../application/auth/errors.js';
import { DuplicateEmailError } from '../domain/auth/duplicate-email.error.js';
import { AuthErrorFilter } from './auth-error.filter.js';

function run(error: Parameters<AuthErrorFilter['catch']>[0]) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({ getResponse: () => ({ status }) }),
  } as unknown as ArgumentsHost;
  new AuthErrorFilter().catch(error, host);
  return { status: status.mock.calls[0][0], body: json.mock.calls[0][0] };
}

describe('AuthErrorFilter', () => {
  it.each([
    [new InvalidCredentialsError(), 401, 'Credenciales inválidas', 'Unauthorized'],
    [new InvalidSessionError(), 401, 'Sesión inválida', 'Unauthorized'],
    [new NotAuthenticatedError(), 401, 'Debes iniciar sesión', 'Unauthorized'],
    [new InactiveAccountError(), 403, 'La cuenta está inactiva', 'Forbidden'],
    [new EmailAlreadyRegisteredError(), 409, 'El correo ya está registrado', 'Conflict'],
    [new DuplicateEmailError(), 409, 'El correo ya está registrado', 'Conflict'],
    [
      new InvalidResetLinkError(),
      400,
      'El enlace para restablecer la contraseña no es válido',
      'Bad Request',
    ],
  ])('traduce %s', (error, statusCode, message, name) => {
    expect(run(error)).toEqual({
      status: statusCode,
      body: { statusCode, message, error: name },
    });
  });

  it('traduce errores de validacion al formato Datos inválidos', () => {
    const errors = [{ field: 'email', message: 'Es obligatorio' }];
    expect(run(new ValidationFailedError(errors))).toEqual({
      status: 400,
      body: { statusCode: 400, message: 'Datos inválidos', errors },
    });
  });
});
