import { AuthApplicationError } from '../auth/errors.js';

export abstract class TournamentApplicationError extends AuthApplicationError {}

export class TournamentNotFoundError extends TournamentApplicationError {
  constructor() {
    super('El torneo no existe');
  }
}

export class AlreadyParticipantError extends TournamentApplicationError {
  constructor() {
    super('Ya sos participante de este torneo');
  }
}

export class JoinRequestAlreadyPendingError extends TournamentApplicationError {
  constructor() {
    super('Ya tenés una solicitud pendiente para este torneo');
  }
}

export class JoinRequestNotFoundError extends TournamentApplicationError {
  constructor() {
    super('La solicitud no existe');
  }
}

export class JoinRequestAlreadyResolvedError extends TournamentApplicationError {
  constructor() {
    super('La solicitud ya fue resuelta');
  }
}

export class NotAllowedToManageTournamentError extends TournamentApplicationError {
  constructor() {
    super('No tenés permisos para gestionar este torneo');
  }
}

export class NotTournamentOrganizerError extends TournamentApplicationError {
  constructor() {
    super('Solo el organizador del torneo puede generar el link de invitación');
  }
}

export class TournamentNotPrivateError extends TournamentApplicationError {
  constructor() {
    super('Solo los torneos privados tienen link de invitación');
  }
}

export class InvitationLinkNotFoundError extends TournamentApplicationError {
  constructor() {
    super('El link de invitación no existe o fue reemplazado');
  }
}
