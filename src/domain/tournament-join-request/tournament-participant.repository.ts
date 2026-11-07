import { UUID } from 'crypto';
import { TournamentParticipant } from '../tournament-participant/tournamentParticipant.js';

export abstract class TournamentParticipantRepository {
  abstract exists(tournamentId: UUID, userId: UUID): Promise<boolean>;
  abstract add(participant: TournamentParticipant): Promise<void>;
}
