import { UUID } from 'crypto';
import { type SupervisorSummary } from '../tournament-supervisor/supervisorSummary.js';
import { TournamentSupervisor } from '../tournament-supervisor/tournamentSupervisor.js';

export abstract class TournamentSupervisorRepository {
  abstract isSupervisorOf(tournamentId: UUID, userId: UUID): Promise<boolean>;
  abstract findByUserId(userId: UUID): Promise<TournamentSupervisor | null>;
  /**
   * Crea la asignación y, en la misma transacción, le otorga al usuario el rol
   * SUPERVISOR si le falta (conserva sus demás roles). Si la asignación falla
   * no se otorga el rol. Lanza AlreadySupervisorError ante la unicidad.
   */
  abstract add(supervisor: TournamentSupervisor): Promise<void>;
  /** true si borró una fila. No toca los roles del usuario. */
  abstract remove(tournamentId: UUID, userId: UUID): Promise<boolean>;
  abstract listByTournament(tournamentId: UUID): Promise<SupervisorSummary[]>;
}
