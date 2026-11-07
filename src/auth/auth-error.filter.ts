import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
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

type KnownError =
  | InvalidCredentialsError
  | InactiveAccountError
  | EmailAlreadyRegisteredError
  | DuplicateEmailError
  | InvalidSessionError
  | InvalidResetLinkError
  | NotAuthenticatedError
  | ValidationFailedError;

@Catch(
  InvalidCredentialsError,
  InactiveAccountError,
  EmailAlreadyRegisteredError,
  DuplicateEmailError,
  InvalidSessionError,
  InvalidResetLinkError,
  NotAuthenticatedError,
  ValidationFailedError,
)
export class AuthErrorFilter implements ExceptionFilter<KnownError> {
  catch(error: KnownError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = translate(error);
    response.status(status).json(body);
  }
}

function translate(error: KnownError): { status: number; body: object } {
  if (error instanceof ValidationFailedError) {
    return {
      status: 400,
      body: { statusCode: 400, message: 'Datos inválidos', errors: error.errors },
    };
  }
  if (error instanceof InvalidResetLinkError) {
    return plain(400, 'Bad Request', error.message);
  }
  if (error instanceof InactiveAccountError) {
    return plain(403, 'Forbidden', error.message);
  }
  if (
    error instanceof EmailAlreadyRegisteredError ||
    error instanceof DuplicateEmailError
  ) {
    return plain(409, 'Conflict', error.message);
  }
  return plain(401, 'Unauthorized', error.message);
}

function plain(statusCode: number, error: string, message: string) {
  return { status: statusCode, body: { statusCode, message, error } };
}
