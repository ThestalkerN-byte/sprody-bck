import { UUID } from 'crypto';
import { JoinRequestRepository } from '../../domain/tournament-join-request/join-request.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { type JoinRequestStatus } from '../../domain/tournament-join-request/iTournamentJoinRequest.js';
import { TournamentJoinRequest } from '../../domain/tournament-join-request/tournamentJoinRequest.js';
import { TournamentNotFoundError } from './errors.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

export class ListJoinRequests {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly requests: JoinRequestRepository,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    status?: JoinRequestStatus,
  ): Promise<TournamentJoinRequest[]> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    return this.requests.listByTournament(tournamentId, status);
  }
}
