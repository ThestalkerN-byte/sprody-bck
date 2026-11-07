import { UUID } from 'crypto';
import { Tournament } from '../tournament/tournament.js';

export abstract class TournamentRepository {
  abstract findById(id: UUID): Promise<Tournament | null>;
  abstract findByInvitationToken(token: string): Promise<Tournament | null>;
  abstract setInvitationToken(tournamentId: UUID, token: string): Promise<void>;
}
