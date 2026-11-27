import { type UUID } from 'crypto';
import {
  MatchResultRepository,
  type RecordResultSummary,
  type ResultMatchSnapshot,
} from '../../domain/match/match-result.repository.js';
import { type Score } from '../../domain/prediction/scoring.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import {
  MatchNotFoundError,
  ResultNotAllowedError,
  TournamentFinishedError, TournamentNotFoundError,
  UNDATED_RESULT_MESSAGE,
} from './errors.js';
import { withPredictionClose, type ScheduledMatch } from './match-views.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

export interface RecordedResult extends Omit<RecordResultSummary, 'match'> {
  match: ScheduledMatch;
}

/**
 * No se carga el resultado de un partido que todavía no empezó (hora de la base). Un partido sin
 * fecha solo admite resultado cuando venció la fecha límite del torneo: si no, los pronósticos
 * seguirían abiertos y quien carga el resultado podría anticiparse a ellos.
 */
export function assertResultAllowed(snapshot: ResultMatchSnapshot | null): void {
  if (!snapshot) throw new MatchNotFoundError();
  const now = snapshot.now.getTime();
  if (snapshot.date) {
    if (now < snapshot.date.getTime()) throw new ResultNotAllowedError();
    return;
  }
  const deadline = snapshot.predictionDeadline;
  if (!deadline || now < deadline.getTime()) {
    throw new ResultNotAllowedError(UNDATED_RESULT_MESSAGE);
  }
}

/**
 * Carga o corrige el resultado de un partido. Solo SADMIN, organizador o supervisor de ese
 * torneo (el rol global no alcanza). Puntúa los pronósticos y recalcula posiciones en la misma
 * transacción; repetir el mismo marcador no cambia nada. Gana la última carga (bajo lock).
 */
export class RecordMatchResult {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly results: MatchResultRepository,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    matchId: UUID,
    score: Score,
  ): Promise<RecordedResult> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    if (tournament.isFinished) throw new TournamentFinishedError();
    const summary = await this.results.record(
      { tournamentId: tournament.id, matchId, score, recordedBy: actor.userId },
      assertResultAllowed,
    );
    return { ...summary, match: withPredictionClose(summary.match, tournament.predictionDeadline) };
  }
}
