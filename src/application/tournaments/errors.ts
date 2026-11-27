import { AuthApplicationError } from '../auth/errors.js';

export abstract class TournamentApplicationError extends AuthApplicationError {}

/**
 * Motivo de un 409 que el front necesita distinguir sin comparar el texto del mensaje
 * (campo `motivo` del cuerpo). Lo llevan solo los errores que lo declaran.
 */
export type ConflictReason =
  | 'con_pronosticos'
  | 'partido_jugado'
  | 'torneo_finalizado'
  | 'equipo_con_partidos';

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
    super('Solo el organizador del torneo puede realizar esta acción');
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

export const PRIZE_LOCKED_MESSAGE =
  'No se pueden cambiar los puestos con premio: el torneo ya tiene partidos jugados';

/** 409 de un PATCH que perdió la carrera contra otro cambio de visibilidad o inscripción. */
export const CONCURRENT_EDIT_MESSAGE =
  'El torneo cambió mientras lo editabas (visibilidad o inscripción): recargalo y volvé a intentar';

export class TournamentLockedError extends TournamentApplicationError {
  constructor(message: string) {
    super(message);
  }
}

export class NotAllowedToCreateTournamentError extends TournamentApplicationError {
  constructor() {
    super('Solo un administrador puede crear torneos');
  }
}

export class SupervisorUserNotFoundError extends TournamentApplicationError {
  constructor() {
    super('El usuario a asignar como supervisor no existe');
  }
}

export class SupervisorNotFoundError extends TournamentApplicationError {
  constructor() {
    super('El usuario no es supervisor de este torneo');
  }
}

export class AlreadySupervisorError extends TournamentApplicationError {
  constructor(scope?: 'este' | 'otro') {
    super(
      scope
        ? `El usuario ya es supervisor de ${scope === 'este' ? 'este' : 'otro'} torneo`
        : 'El usuario ya es supervisor de un torneo',
    );
  }
}

export class OrganizerCannotBeSupervisorError extends TournamentApplicationError {
  constructor() {
    super('El organizador no puede ser supervisor de su propio torneo');
  }
}

export class NotAllowedToListAllTournamentsError extends TournamentApplicationError {
  constructor() {
    super('Solo un SADMIN puede ver todos los torneos');
  }
}

export class NotAllowedToViewStandingsError extends TournamentApplicationError {
  constructor() {
    super('No tenés acceso a las posiciones de este torneo');
  }
}

/** No poder ver datos de un torneo privado (equipos, fixture). */
export class NotAllowedToViewTournamentError extends TournamentApplicationError {
  constructor() {
    super('No tenés acceso a los datos de este torneo');
  }
}

export class TeamNotFoundError extends TournamentApplicationError {
  constructor() {
    super('El equipo no pertenece a este torneo');
  }
}

export class RoundNotFoundError extends TournamentApplicationError {
  constructor() {
    super('La fecha no existe en este torneo');
  }
}

/** Detalle por partido en operaciones masivas (todo o nada). */
export interface MatchIssue {
  partidoId: string;
  motivo: 'no_existe' | 'cerrado';
}

/** Partido inexistente o de otro torneo: indistinguibles a propósito (contra IDOR). */
export class MatchNotFoundError extends TournamentApplicationError {
  constructor(readonly details?: MatchIssue[]) {
    super('El partido no existe en este torneo');
  }
}

export class DuplicateTeamError extends TournamentApplicationError {
  constructor() {
    super('Ese nombre de equipo ya está en el torneo');
  }
}

export class TeamAlreadyPlaysInRoundError extends TournamentApplicationError {
  constructor() {
    super('Un equipo no puede jugar más de un partido en la misma fecha');
  }
}

export class MatchNotEditableError extends TournamentApplicationError {
  constructor(
    message: string,
    readonly reason?: ConflictReason,
  ) {
    super(message);
  }
}

/** Partido pendiente con pronósticos: borrarlo exige confirmarlo con `borrarPronosticos=true`. */
export class MatchHasPredictionsError extends TournamentApplicationError {
  readonly reason: ConflictReason = 'con_pronosticos';

  constructor(readonly predictions: number) {
    super(
      `El partido tiene ${predictions} ${predictions === 1 ? 'pronóstico' : 'pronósticos'}: ` +
        'para eliminarlo igual enviá borrarPronosticos=true',
    );
  }
}

/** El equipo juega partidos del torneo: hay que eliminarlos (o reasignarlos) antes de quitarlo. */
export class TeamHasMatchesError extends TournamentApplicationError {
  readonly reason: ConflictReason = 'equipo_con_partidos';

  constructor(readonly matches: number) {
    super(
      `El equipo juega ${matches} ${matches === 1 ? 'partido' : 'partidos'} en este torneo: ` +
        'eliminalos o cambiá los equipos antes de quitarlo',
    );
  }
}

export const PLAYED_MATCH_DELETE_MESSAGE = 'No se puede eliminar un partido ya jugado';

export class NotTournamentParticipantError extends TournamentApplicationError {
  constructor() {
    super('El jugador no participa de este torneo');
  }
}

export class NotAllowedToPredictForOthersError extends TournamentApplicationError {
  constructor() {
    super('Solo un supervisor de este torneo puede cargar pronósticos de otro jugador');
  }
}

/** La base rechazó el pronóstico (por ejemplo, el jugador no tiene el rol JUGADOR). */
export class PredictionRejectedError extends TournamentApplicationError {
  constructor() {
    super('El jugador no puede pronosticar en este torneo');
  }
}

export class PredictionClosedError extends TournamentApplicationError {
  constructor(readonly details?: MatchIssue[]) {
    super('Los pronósticos de este partido ya cerraron');
  }
}

export class ResultNotAllowedError extends TournamentApplicationError {
  constructor(message = 'No se puede cargar el resultado antes de que empiece el partido') {
    super(message);
  }
}

/** Mensaje de ResultNotAllowedError para un partido sin fecha con los pronósticos todavía abiertos. */
export const UNDATED_RESULT_MESSAGE =
  'El partido no tiene fecha y los pronósticos siguen abiertos: cargá la fecha del partido o esperá la fecha límite del torneo';

export class ParticipantNotFoundError extends TournamentApplicationError {
  constructor() {
    super('El usuario no participa de este torneo');
  }
}

export class CannotRemoveOrganizerError extends TournamentApplicationError {
  constructor(message = 'No se puede dar de baja al organizador del torneo') {
    super(message);
  }
}

/** Abandonar el torneo por cuenta propia solo se permite antes del primer partido jugado. */
export class CannotLeaveStartedTournamentError extends TournamentApplicationError {
  constructor() {
    super('No podés abandonar el torneo: ya tiene partidos jugados');
  }
}

/** Un torneo finalizado es definitivo: no admite altas, bajas, pronósticos, resultados ni cambios. */
export class TournamentFinishedError extends TournamentApplicationError {
  readonly reason: ConflictReason = 'torneo_finalizado';

  constructor() {
    super('El torneo está finalizado y no admite cambios');
  }
}

export class TournamentAlreadyFinishedError extends TournamentApplicationError {
  constructor() {
    super('El torneo ya estaba finalizado');
  }
}

export class TournamentHasPendingMatchesError extends TournamentApplicationError {
  constructor() {
    super('No se puede finalizar el torneo: todavía tiene partidos pendientes');
  }
}

/**
 * La baja hecha por el organizador o SADMIN es una expulsión: esa persona no puede volver a
 * unirse, ni por alta directa ni por solicitud. Abandonar por cuenta propia no expulsa.
 */
export class ParticipantExpelledError extends TournamentApplicationError {
  constructor() {
    super('Fuiste dado de baja de este torneo y no podés volver a unirte');
  }
}
