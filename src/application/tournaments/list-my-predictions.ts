import { type UUID } from 'crypto';
import {
  isPredictionOpen,
  predictionClosesAt,
} from '../../domain/prediction/prediction-window.js';
import {
  PredictionRepository,
  type PredictionView,
} from '../../domain/prediction/prediction.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { NotTournamentParticipantError, TournamentNotFoundError } from './errors.js';
import { type ScheduledMatch } from './match-views.js';
import { type TournamentActor } from './tournament-access.js';

export interface MyPredictionItem {
  match: ScheduledMatch;
  prediction: PredictionView | null;
  closed: boolean;
}

/**
 * Pronósticos del propio jugador: todos los partidos de la jornada (o del torneo), los haya
 * pronosticado o no, para armar la grilla. Siempre filtra por el usuario del token: nunca
 * devuelve pronósticos de otros (no se filtran antes del cierre).
 */
export class ListMyPredictions {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly participants: TournamentParticipantRepository,
    private readonly predictions: PredictionRepository,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    round: number | null,
  ): Promise<MyPredictionItem[]> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    if (!(await this.participants.exists(tournament.id, actor.userId))) {
      throw new NotTournamentParticipantError();
    }
    const mine = await this.predictions.listMine(tournament.id, actor.userId, round);
    return mine.rows.map(({ match, prediction }) => ({
      match: { ...match, predictionsCloseAt: predictionClosesAt(match.date, mine.tournamentDeadline) },
      prediction,
      closed: !isPredictionOpen(match, mine.tournamentDeadline, mine.now),
    }));
  }
}
