import { type UUID } from 'crypto';
import { type RoundSummary } from '../../domain/match/fixture.js';
import { FixtureRepository } from '../../domain/match/fixture.repository.js';
import { isPredictionOpen } from '../../domain/prediction/prediction-window.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import {
  NotAllowedToViewTournamentError,
  RoundNotFoundError,
  TournamentNotFoundError,
} from './errors.js';
import { withPredictionClose, type ScheduledMatch } from './match-views.js';
import { tournamentViewAccess, type TournamentActor } from './tournament-access.js';

export interface MatchItem extends ScheduledMatch {
  predictionsOpen: boolean;
}

export interface MatchdayView {
  round: number;
  rounds: RoundSummary[];
  matches: MatchItem[];
}

/**
 * Partidos de una jornada (fecha) del torneo, paginado natural por jornada.
 * Misma visibilidad que las posiciones. Sin `round` se muestra la jornada actual.
 */
export class ListMatches {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly participants: TournamentParticipantRepository,
    private readonly fixture: FixtureRepository,
  ) {}

  async execute(
    actor: TournamentActor | null,
    tournamentId: UUID,
    round: number | null,
  ): Promise<MatchdayView> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    const { canView } = await tournamentViewAccess(
      actor,
      tournament,
      this.supervisors,
      this.participants,
    );
    if (!canView) throw new NotAllowedToViewTournamentError();

    const view = await this.fixture.roundFixture(tournament.id, round);
    if (!view) throw new RoundNotFoundError();
    const deadline = tournament.predictionDeadline;
    return {
      round: view.round,
      rounds: view.rounds,
      matches: view.matches.map((m) => ({
        ...withPredictionClose(m, deadline),
        predictionsOpen: isPredictionOpen(m, deadline, view.now),
      })),
    };
  }
}
