import { UUID } from 'crypto';
import { TournamentParticipant } from '../tournament-participant/tournamentParticipant.js';

export interface RemoveParticipantOptions {
  /** Abandono propio: solo si el torneo todavía no tiene partidos jugados (se revalida bajo lock). */
  onlyBeforeFirstPlayedMatch: boolean;
}

export abstract class TournamentParticipantRepository {
  abstract exists(tournamentId: UUID, userId: UUID): Promise<boolean>;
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
