import { randomUUID, type UUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { JoinRequestRepository } from '../../domain/tournament-join-request/join-request.repository.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentJoinRequest } from '../../domain/tournament-join-request/tournamentJoinRequest.js';
import { TournamentParticipant } from '../../domain/tournament-participant/tournamentParticipant.js';
import {
  AlreadyParticipantError,
  JoinRequestAlreadyPendingError,
  TournamentFinishedError,
  TournamentNotFoundError,
} from './errors.js';

export type JoinOutcome =
  | { outcome: 'joined' }
  | { outcome: 'requested'; request: TournamentJoinRequest };

export class JoinTournament {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly participants: TournamentParticipantRepository,
    private readonly requests: JoinRequestRepository,
    private readonly clock: Clock,
  ) {}

  async execute(command: { userId: UUID; tournamentId: UUID }): Promise<JoinOutcome> {
    const { userId, tournamentId } = command;
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    if (tournament.isFinished) throw new TournamentFinishedError();
    if (await this.participants.exists(tournamentId, userId)) {
      throw new AlreadyParticipantError();
    }
    const now = this.clock.now();

    if (tournament.visibility === 'publico') {
      await this.participants.add(new TournamentParticipant(tournamentId, userId, now));
      return { outcome: 'joined' };
    }

    if (await this.requests.findPending(tournamentId, userId)) {
      throw new JoinRequestAlreadyPendingError();
    }
    const request = await this.requests.insert(
      new TournamentJoinRequest(
        randomUUID(),
        tournamentId,
        userId,
        'pendiente',
        now,
        null,
        null,
      ),
    );
    return { outcome: 'requested', request };
  }
}
