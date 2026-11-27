import { UUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { JoinRequestRepository } from '../../domain/tournament-join-request/join-request.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentJoinRequest } from '../../domain/tournament-join-request/tournamentJoinRequest.js';
import {
  JoinRequestAlreadyResolvedError,
  JoinRequestNotFoundError,
  TournamentFinishedError, TournamentNotFoundError,
} from './errors.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

export class ResolveJoinRequest {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly requests: JoinRequestRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    actor: TournamentActor,
    requestId: UUID,
    decision: 'aceptada' | 'rechazada',
  ): Promise<TournamentJoinRequest> {
    const request = await this.requests.findById(requestId);
    if (!request) throw new JoinRequestNotFoundError();
    const tournament = await this.tournaments.findById(request.tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    if (tournament.isFinished) throw new TournamentFinishedError();
    if (request.status !== 'pendiente') throw new JoinRequestAlreadyResolvedError();

    const resolved = await this.requests.resolve(
      requestId,
      decision,
      actor.userId,
      this.clock.now(),
    );
    if (!resolved) throw new JoinRequestAlreadyResolvedError();
    return resolved;
  }
}
