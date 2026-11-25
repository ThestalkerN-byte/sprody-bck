import { type FixtureMatch } from '../../domain/match/fixture.js';
import { predictionClosesAt } from '../../domain/prediction/prediction-window.js';

/** Partido con el cierre de sus pronósticos ya calculado. */
export interface ScheduledMatch extends FixtureMatch {
  /** Lo primero entre el inicio del partido y la fecha límite del torneo (null = sin cierre por fecha). */
  predictionsCloseAt: Date | null;
}

export function withPredictionClose(
  match: FixtureMatch,
  tournamentDeadline: Date | null,
): ScheduledMatch {
  return { ...match, predictionsCloseAt: predictionClosesAt(match.date, tournamentDeadline) };
}
