import { type UUID } from 'crypto';
import { FixtureRepository } from '../../domain/match/fixture.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { throwIfErrors } from '../auth/validation.js';
import { TournamentFinishedError, TournamentNotFoundError } from './errors.js';
import { withPredictionClose, type ScheduledMatch } from './match-views.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

export interface CreateMatchInput {
  round: number;
  homeTeamId: UUID;
  awayTeamId: UUID;
  date: Date | null;
}

/** Crea un partido en una fecha del torneo. Solo SADMIN, organizador o supervisor del torneo. */
export class CreateMatch {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly fixture: FixtureRepository,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    input: CreateMatchInput,
  ): Promise<ScheduledMatch> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    if (tournament.isFinished) throw new TournamentFinishedError();
    if (input.homeTeamId === input.awayTeamId) {
      throwIfErrors([{ field: 'visitanteId', message: 'Debe ser distinto del equipo local' }]);
    }
    if (input.date && Number.isNaN(input.date.getTime())) {
      throwIfErrors([{ field: 'fecha', message: 'No es válida' }]);
    }
    const match = await this.fixture.createMatch({ tournamentId: tournament.id, ...input });
    return withPredictionClose(match, tournament.predictionDeadline);
  }
}
