import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import {
  CannotRemoveOwnSuperadminError,
  NotAllowedToUpdateProfileError,
  NotAllowedToUpdateRolesError,
  UserNotFoundError,
} from '../application/users/errors.js';

type KnownError =
  | UserNotFoundError
  | NotAllowedToUpdateRolesError
  | NotAllowedToUpdateProfileError
  | CannotRemoveOwnSuperadminError;

@Catch(
  UserNotFoundError,
  NotAllowedToUpdateRolesError,
  NotAllowedToUpdateProfileError,
  CannotRemoveOwnSuperadminError,
)
export class UserErrorFilter implements ExceptionFilter<KnownError> {
  catch(error: KnownError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    let statusCode = 409;
    let label = 'Conflict';
    if (error instanceof UserNotFoundError) {
      statusCode = 404;
      label = 'Not Found';
    } else if (
      error instanceof NotAllowedToUpdateRolesError ||
      error instanceof NotAllowedToUpdateProfileError
    ) {
      statusCode = 403;
      label = 'Forbidden';
    }
    response.status(statusCode).json({ statusCode, message: error.message, error: label });
  }
}
