import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import {
  AlreadyParticipantError,
  AlreadySupervisorError,
  JoinRequestAlreadyPendingError,
  JoinRequestAlreadyResolvedError,
  InvitationLinkNotFoundError,
  JoinRequestNotFoundError,
  NotAllowedToCreateTournamentError,
  NotAllowedToListAllTournamentsError,
  NotAllowedToManageTournamentError,
  NotAllowedToViewStandingsError,
  NotTournamentOrganizerError,
  OrganizerCannotBeSupervisorError,
  SupervisorNotFoundError,
  SupervisorUserNotFoundError,
  TournamentApplicationError,
  TournamentLockedError,
  TournamentNotFoundError,
  TournamentNotPrivateError,
} from '../application/tournaments/errors.js';

@Catch(TournamentApplicationError)
export class TournamentErrorFilter implements ExceptionFilter<TournamentApplicationError> {
  catch(error: TournamentApplicationError, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const [statusCode, name] = translate(error);
    response
      .status(statusCode)
      .json({ statusCode, message: error.message, error: name });
  }
}

function translate(error: TournamentApplicationError): [number, string] {
  if (
    error instanceof TournamentNotFoundError ||
    error instanceof JoinRequestNotFoundError ||
    error instanceof InvitationLinkNotFoundError ||
    error instanceof SupervisorUserNotFoundError ||
    error instanceof SupervisorNotFoundError
  ) {
    return [404, 'Not Found'];
  }
  if (
    error instanceof NotAllowedToManageTournamentError ||
    error instanceof NotAllowedToCreateTournamentError ||
    error instanceof NotAllowedToListAllTournamentsError ||
    error instanceof NotAllowedToViewStandingsError ||
    error instanceof NotTournamentOrganizerError
  ) {
    return [403, 'Forbidden'];
  }
  if (
    error instanceof AlreadyParticipantError ||
    error instanceof TournamentLockedError ||
    error instanceof TournamentNotPrivateError ||
    error instanceof JoinRequestAlreadyPendingError ||
    error instanceof JoinRequestAlreadyResolvedError ||
    error instanceof AlreadySupervisorError ||
    error instanceof OrganizerCannotBeSupervisorError
  ) {
    return [409, 'Conflict'];
  }
  return [500, 'Internal Server Error'];
}
