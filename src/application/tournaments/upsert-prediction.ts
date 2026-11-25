import { type UUID } from 'crypto';
import {
  PredictionRepository,
  type PredictionView,
} from '../../domain/prediction/prediction.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import {
  NotAllowedToPredictForOthersError,
  NotTournamentParticipantError,
  TournamentFinishedError, TournamentNotFoundError,
} from './errors.js';
import { predictionWindowGuard } from './prediction-guards.js';
import { type TournamentActor } from './tournament-access.js';

export interface UpsertPredictionInput {
  home: number;
  away: number;
  /** Jugador a nombre de quien se carga; solo un supervisor de ese torneo puede indicar otro. */
  userId?: UUID;
}

/**
 * Crea o edita el pronóstico de un partido (idempotente).
 * - El jugador carga el suyo; un supervisor de ESE torneo puede cargarlo a nombre de un
 *   participante, también solo dentro del plazo.
 * - Plazo: lo primero entre el inicio del partido y la fecha límite del torneo, con la hora de la
 *   base; un partido jugado está cerrado (409).
 */
export class UpsertPrediction {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly participants: TournamentParticipantRepository,
    private readonly predictions: PredictionRepository,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    matchId: UUID,
    input: UpsertPredictionInput,
  ): Promise<PredictionView> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    if (tournament.isFinished) throw new TournamentFinishedError();

    const target = input.userId ?? actor.userId;
    if (target !== actor.userId && !(await this.supervisors.isSupervisorOf(tournament.id, actor.userId))) {
      throw new NotAllowedToPredictForOthersError();
    }
    if (!(await this.participants.exists(tournament.id, target))) {
      throw new NotTournamentParticipantError();
    }

    const [saved] = await this.predictions.save(
      {
        tournamentId: tournament.id,
        userId: target,
        loadedBy: actor.userId,
        predictions: [{ matchId, home: input.home, away: input.away }],
      },
      predictionWindowGuard([matchId], false),
    );
    return saved;
  }
}
