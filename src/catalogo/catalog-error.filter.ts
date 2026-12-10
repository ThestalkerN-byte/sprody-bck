import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import {
  SportMarkerLockedError,
  SportNameTakenError,
  SportNotFoundError,
} from '../application/catalog/errors.js';

type KnownError = SportNotFoundError | SportNameTakenError | SportMarkerLockedError;

@Catch(SportNotFoundError, SportNameTakenError, SportMarkerLockedError)
export class CatalogErrorFilter implements ExceptionFilter<KnownError> {
  catch(error: KnownError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const notFound = error instanceof SportNotFoundError;
    const statusCode = notFound ? 404 : 409;
    const label = notFound ? 'Not Found' : 'Conflict';
    response.status(statusCode).json({ statusCode, message: error.message, error: label });
  }
}
