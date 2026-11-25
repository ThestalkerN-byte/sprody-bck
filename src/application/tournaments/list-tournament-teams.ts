import { type UUID } from 'crypto';
import { type TeamRef } from '../../domain/match/fixture.js';
import { FixtureRepository } from '../../domain/match/fixture.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { NotAllowedToViewTournamentError, TournamentNotFoundError } from './errors.js';
import { tournamentViewAccess, type TournamentActor } from './tournament-access.js';

/** Equipos del torneo, con la misma visibilidad que las posiciones. */
export class ListTournamentTeams {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly participants: TournamentParticipantRepository,
    private readonly fixture: FixtureRepository,
  ) {}

  async execute(actor: TournamentActor | null, tournamentId: UUID): Promise<TeamRef[]> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    const { canView } = await tournamentViewAccess(
      actor,
      tournament,
      this.supervisors,
      this.participants,
    );
    if (!canView) throw new NotAllowedToViewTournamentError();
    return this.fixture.listTeams(tournament.id);
  }
}
