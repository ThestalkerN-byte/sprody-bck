import { UUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { type SupervisorSummary } from '../../domain/tournament-supervisor/supervisorSummary.js';
import { TournamentSupervisor } from '../../domain/tournament-supervisor/tournamentSupervisor.js';
import {
  AlreadySupervisorError,
  OrganizerCannotBeSupervisorError,
  SupervisorUserNotFoundError,
  TournamentFinishedError,
  TournamentNotFoundError,
} from './errors.js';
import { assertIsOrganizer, type TournamentActor } from './tournament-access.js';

/** Asigna un supervisor al torneo (le otorga el rol SUPERVISOR si falta); solo organizador o SADMIN. */
export class AssignSupervisor {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly users: UserRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    userId: UUID,
  ): Promise<SupervisorSummary> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    assertIsOrganizer(actor, tournament);
    if (tournament.isFinished) throw new TournamentFinishedError();

    const user = await this.users.findById(userId);
    if (!user) throw new SupervisorUserNotFoundError();
    if (tournament.organizerId === userId) throw new OrganizerCannotBeSupervisorError();

    const current = await this.supervisors.findByUserId(userId);
    if (current) {
      throw new AlreadySupervisorError(current.tournamentId === tournamentId ? 'este' : 'otro');
    }

    const assignedAt = this.clock.now();
    await this.supervisors.add(new TournamentSupervisor(tournamentId, userId, assignedAt));
    return {
      userId,
      email: user.email,
      name: user.name,
      lastName: user.lastName,
      assignedAt,
    };
  }
}
