import { UUID } from 'crypto';
import { TournamentParticipant } from '../tournament-participant/tournamentParticipant.js';

export interface RemoveParticipantOptions {
  /** Abandono propio: solo si el torneo todavía no tiene partidos jugados (se revalida bajo lock). */
  onlyBeforeFirstPlayedMatch: boolean;
  /**
   * Baja hecha por el organizador o SADMIN: queda registrada como expulsión (`expelledBy` es
   * quien la hizo) y esa persona no puede volver a unirse. Null en el abandono propio.
   */
  expelledBy: UUID | null;
}

export abstract class TournamentParticipantRepository {
  abstract exists(tournamentId: UUID, userId: UUID): Promise<boolean>;
  /** Alta con el torneo bloqueado. Lanza TournamentFinishedError o ParticipantExpelledError. */
  abstract add(participant: TournamentParticipant): Promise<void>;
  /**
   * Da de baja a un participante y recalcula los puestos de los demás, en una transacción con el
   * torneo bloqueado. Conserva sus pronósticos. Devuelve false si no era participante.
   * Lanza TournamentNotFoundError, TournamentFinishedError o CannotLeaveStartedTournamentError.
   */
  abstract remove(
    tournamentId: UUID,
    userId: UUID,
    options: RemoveParticipantOptions,
  ): Promise<boolean>;
}
