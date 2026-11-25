import { UUID } from 'crypto';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import {
  SupervisorNotFoundError,
  TournamentFinishedError,
  TournamentNotFoundError,
} from './errors.js';
import { assertIsOrganizer, type TournamentActor } from './tournament-access.js';

/** Quita a un supervisor del torneo (no le revoca el rol); solo organizador o SADMIN. */
export class RemoveSupervisor {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
  ) {}

  async execute(actor: TournamentActor, tournamentId: UUID, userId: UUID): Promise<void> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    assertIsOrganizer(actor, tournament);
    if (tournament.isFinished) throw new TournamentFinishedError();
    if (!(await this.supervisors.remove(tournamentId, userId))) throw new SupervisorNotFoundError();
  }
}
