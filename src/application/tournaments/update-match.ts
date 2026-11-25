import { type UUID } from 'crypto';
import { FixtureRepository } from '../../domain/match/fixture.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { throwIfErrors } from '../auth/validation.js';
import { TournamentFinishedError, TournamentNotFoundError } from './errors.js';
import { withPredictionClose, type ScheduledMatch } from './match-views.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

/** `undefined` = no se cambia; `date: null` deja el partido sin fecha. */
export interface UpdateMatchInput {
  homeTeamId?: UUID;
  awayTeamId?: UUID;
  date?: Date | null;
}

/**
 * Edita equipos o fecha de un partido. Solo si sigue pendiente y nadie lo pronosticó todavía
 * (cambiarlo después alteraría pronósticos ya hechos). Solo quien gestiona el torneo.
 */
export class UpdateMatch {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly fixture: FixtureRepository,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    matchId: UUID,
    input: UpdateMatchInput,
  ): Promise<ScheduledMatch> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    if (tournament.isFinished) throw new TournamentFinishedError();
    await assertCanManage(actor, tournament, this.supervisors);
    if (
      input.homeTeamId === undefined &&
      input.awayTeamId === undefined &&
      input.date === undefined
    ) {
      throwIfErrors([{ field: 'body', message: 'Debe indicar al menos un campo a modificar' }]);
    }
    if (input.date && Number.isNaN(input.date.getTime())) {
      throwIfErrors([{ field: 'fecha', message: 'No es válida' }]);
    }
    if (input.homeTeamId !== undefined && input.homeTeamId === input.awayTeamId) {
      throwIfErrors([{ field: 'visitanteId', message: 'Debe ser distinto del equipo local' }]);
    }
    const match = await this.fixture.updateMatch({ tournamentId: tournament.id, matchId, ...input });
    return withPredictionClose(match, tournament.predictionDeadline);
  }
}
