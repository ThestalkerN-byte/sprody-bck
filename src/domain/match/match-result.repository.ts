import { type UUID } from 'crypto';
import { type Score } from '../prediction/scoring.js';
import { type FixtureMatch } from './fixture.js';
import { type MatchStatus } from './iMatch.js';

export interface RecordResultCommand {
  tournamentId: UUID;
  matchId: UUID;
  score: Score;
  recordedBy: UUID;
}

export interface ResultMatchSnapshot {
  matchId: UUID;
  status: MatchStatus;
  date: Date | null;
  /** Hora de la base. */
  now: Date;
  /** Fecha límite de pronósticos del torneo (null si no tiene). */
  predictionDeadline: Date | null;
}

/** Valida dentro de la transacción si se puede cargar el resultado (lanza si no). `null` = no existe en el torneo. */
export type ResultGuard = (snapshot: ResultMatchSnapshot | null) => void;

export interface RecordResultSummary {
  match: FixtureMatch;
  /** Pronósticos del partido puntuados. */
  evaluatedPredictions: number;
  /** Filas de `posiciones` que cambiaron (totales o puesto). */
  updatedStandings: number;
  /** true si el partido ya estaba jugado con otro marcador. */
  correction: boolean;
}

export abstract class MatchResultRepository {
  /**
   * En UNA transacción con el torneo bloqueado: marcador + estado 'jugado' + auditoría,
   * puntos de cada pronóstico (regla del dominio) y recálculo de `posiciones`.
   * Repetir el mismo marcador no cambia nada (idempotente).
   */
  abstract record(command: RecordResultCommand, guard: ResultGuard): Promise<RecordResultSummary>;
}
