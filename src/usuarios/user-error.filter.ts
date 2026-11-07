import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import {
  CannotRemoveOwnSuperadminError,
  NotAllowedToUpdateRolesError,
  UserNotFoundError,
} from '../application/users/errors.js';

type KnownError =
  | UserNotFoundError
  | NotAllowedToUpdateRolesError
  | CannotRemoveOwnSuperadminError;

@Catch(UserNotFoundError, NotAllowedToUpdateRolesError, CannotRemoveOwnSuperadminError)
export class UserErrorFilter implements ExceptionFilter<KnownError> {
  catch(error: KnownError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    let statusCode = 409;
    let label = 'Conflict';
    if (error instanceof UserNotFoundError) {
      statusCode = 404;
      label = 'Not Found';
    } else if (error instanceof NotAllowedToUpdateRolesError) {
      statusCode = 403;
      label = 'Forbidden';
    }
    response.status(statusCode).json({ statusCode, message: error.message, error: label });
  }
}
