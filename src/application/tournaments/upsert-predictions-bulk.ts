import { type UUID } from 'crypto';
import {
  PredictionRepository,
  type PredictionView,
  type PredictionWrite,
} from '../../domain/prediction/prediction.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { throwIfErrors } from '../auth/validation.js';
import { NotTournamentParticipantError, TournamentFinishedError, TournamentNotFoundError } from './errors.js';
import { predictionWindowGuard } from './prediction-guards.js';
import { type TournamentActor } from './tournament-access.js';

export const MAX_BULK_PREDICTIONS = 50;

/**
 * Carga varios pronósticos propios de una vez (por ejemplo, una jornada entera). Todo o nada:
 * si algún partido no es del torneo (404) o ya cerró (409) no se guarda ninguno, y el error
 * detalla cuáles fallaron.
 */
export class UpsertPredictionsBulk {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly participants: TournamentParticipantRepository,
    private readonly predictions: PredictionRepository,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    predictions: PredictionWrite[],
  ): Promise<PredictionView[]> {
    const ids = predictions.map((p) => p.matchId);
    if (ids.length === 0 || ids.length > MAX_BULK_PREDICTIONS) {
      throwIfErrors([
        { field: 'pronosticos', message: `Debe tener entre 1 y ${MAX_BULK_PREDICTIONS} pronósticos` },
      ]);
    }
    if (new Set(ids).size !== ids.length) {
      throwIfErrors([{ field: 'pronosticos', message: 'Hay partidos repetidos' }]);
    }
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    if (tournament.isFinished) throw new TournamentFinishedError();
    if (!(await this.participants.exists(tournament.id, actor.userId))) {
      throw new NotTournamentParticipantError();
    }
    return this.predictions.save(
      { tournamentId: tournament.id, userId: actor.userId, loadedBy: actor.userId, predictions },
      predictionWindowGuard(ids, true),
    );
  }
}
