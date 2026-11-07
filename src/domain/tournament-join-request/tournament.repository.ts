import { UUID } from 'crypto';
import { Tournament } from '../tournament/tournament.js';

export interface TournamentUsage {
  participants: boolean;
  teams: boolean;
  matches: boolean;
}

export abstract class TournamentRepository {
  abstract findById(id: UUID): Promise<Tournament | null>;
  abstract findByInvitationToken(token: string): Promise<Tournament | null>;
  abstract setInvitationToken(tournamentId: UUID, token: string): Promise<void>;
  /** Guarda el torneo, copia las reglas de su plantilla y genera sus rondas, todo en una transacción. */
  abstract create(tournament: Tournament): Promise<void>;
  /**
   * Guarda el torneo editado. `rounds` indica el cambio de cantidad de rondas
   * (de `from` a `to`); agregar o borrar rondas va en la misma transacción.
   */
  abstract update(
    tournament: Tournament,
    rounds: { from: number; to: number } | null,
  ): Promise<void>;
  abstract usage(tournamentId: UUID): Promise<TournamentUsage>;
}
