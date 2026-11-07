import { UUID } from 'crypto';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { type SupervisorSummary } from '../../domain/tournament-supervisor/supervisorSummary.js';
import { TournamentNotFoundError } from './errors.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

export class ListSupervisors {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
  ) {}

  async execute(actor: TournamentActor, tournamentId: UUID): Promise<SupervisorSummary[]> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    return this.supervisors.listByTournament(tournamentId);
  }
}
