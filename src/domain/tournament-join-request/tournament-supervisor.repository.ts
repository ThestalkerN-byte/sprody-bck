import { UUID } from 'crypto';

export abstract class TournamentSupervisorRepository {
  abstract isSupervisorOf(tournamentId: UUID, userId: UUID): Promise<boolean>;
}
