import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import {
  AlreadyParticipantError,
  ParticipantExpelledError,
  CannotLeaveStartedTournamentError,
  CannotRemoveOrganizerError,
  ParticipantNotFoundError,
  TournamentAlreadyFinishedError,
  TournamentFinishedError,
  TournamentHasPendingMatchesError,
  DuplicateTeamError,
  NotAllowedToPredictForOthersError,
  NotTournamentParticipantError,
  PredictionClosedError,
  PredictionRejectedError,
  ResultNotAllowedError,
  MatchHasPredictionsError,
  MatchNotEditableError,
  MatchNotFoundError,
  type ConflictReason,
  NotAllowedToViewTournamentError,
  RoundNotFoundError,
  TeamAlreadyPlaysInRoundError,
  TeamHasMatchesError,
  TeamNotFoundError,
  type MatchIssue,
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
    const details = detailsOf(error);
    const reason = reasonOf(error);
    response.status(statusCode).json({
      statusCode,
      message: error.message,
      error: name,
      ...(reason ? { motivo: reason } : {}),
      ...(error instanceof MatchHasPredictionsError ? { pronosticos: error.predictions } : {}),
      ...(error instanceof TeamHasMatchesError ? { partidos: error.matches } : {}),
      ...(details ? { detalles: details } : {}),
    });
  }
}

function translate(error: TournamentApplicationError): [number, string] {
  if (
    error instanceof TournamentNotFoundError ||
    error instanceof JoinRequestNotFoundError ||
    error instanceof InvitationLinkNotFoundError ||
    error instanceof SupervisorUserNotFoundError ||
    error instanceof SupervisorNotFoundError ||
    error instanceof TeamNotFoundError ||
    error instanceof RoundNotFoundError ||
    error instanceof MatchNotFoundError ||
    error instanceof ParticipantNotFoundError
  ) {
    return [404, 'Not Found'];
  }
  if (
    error instanceof NotAllowedToManageTournamentError ||
    error instanceof NotAllowedToCreateTournamentError ||
    error instanceof NotAllowedToListAllTournamentsError ||
    error instanceof NotAllowedToViewStandingsError ||
    error instanceof NotAllowedToViewTournamentError ||
    error instanceof NotTournamentParticipantError ||
    error instanceof NotAllowedToPredictForOthersError ||
    error instanceof PredictionRejectedError ||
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
    error instanceof OrganizerCannotBeSupervisorError ||
    error instanceof DuplicateTeamError ||
    error instanceof TeamAlreadyPlaysInRoundError ||
    error instanceof MatchNotEditableError ||
    error instanceof MatchHasPredictionsError ||
    error instanceof TeamHasMatchesError ||
    error instanceof PredictionClosedError ||
    error instanceof ResultNotAllowedError ||
    error instanceof CannotRemoveOrganizerError ||
    error instanceof CannotLeaveStartedTournamentError ||
    error instanceof TournamentFinishedError ||
    error instanceof TournamentAlreadyFinishedError ||
    error instanceof TournamentHasPendingMatchesError ||
    error instanceof ParticipantExpelledError
  ) {
    return [409, 'Conflict'];
  }
  return [500, 'Internal Server Error'];
}

/** Detalle por partido de una operación masiva (todo o nada), si lo hay. */
function detailsOf(error: TournamentApplicationError): MatchIssue[] | undefined {
  if (error instanceof MatchNotFoundError || error instanceof PredictionClosedError) {
    return error.details;
  }
  return undefined;
}

/** `motivo` de un 409 que el front distingue (ver ConflictReason), si el error lo declara. */
function reasonOf(error: TournamentApplicationError): ConflictReason | undefined {
  if (
    error instanceof MatchHasPredictionsError ||
    error instanceof MatchNotEditableError ||
    error instanceof TeamHasMatchesError ||
    error instanceof TournamentFinishedError
  ) {
    return error.reason;
  }
  return undefined;
}
