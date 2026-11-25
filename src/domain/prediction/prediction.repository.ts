import { type UUID } from 'crypto';
import { type FixtureMatch } from '../match/fixture.js';
import { type MatchStatus } from '../match/iMatch.js';
import { type Score } from './scoring.js';

/** Estado de un partido leído dentro de la transacción, con la hora de la base. */
export interface PredictionMatchSnapshot {
  matchId: UUID;
  status: MatchStatus;
  date: Date | null;
  tournamentDeadline: Date | null;
  now: Date;
}

export interface PredictionWrite extends Score {
  matchId: UUID;
}

export interface SavePredictionsCommand {
  tournamentId: UUID;
  /** Jugador al que corresponden los pronósticos. */
  userId: UUID;
  /** Quien los carga: el jugador o un supervisor del torneo. */
  loadedBy: UUID;
  predictions: PredictionWrite[];
}

export interface PredictionView extends Score {
  id: UUID;
  matchId: UUID;
  points: number | null;
  loadedBySupervisor: boolean;
  updatedAt: Date;
  /** true si se creó en esta operación (false si se actualizó o no cambió). */
  created: boolean;
}

/**
 * Valida, dentro de la transacción y con el torneo bloqueado, que se puede escribir.
 * Recibe los partidos encontrados del torneo (los de otro torneo no aparecen) y lanza si no.
 */
export type PredictionGuard = (snapshots: ReadonlyMap<UUID, PredictionMatchSnapshot>) => void;

export interface MyPredictionRow {
  match: FixtureMatch;
  prediction: PredictionView | null;
}

export interface MyPredictions {
  rows: MyPredictionRow[];
  tournamentDeadline: Date | null;
  now: Date;
}

export abstract class PredictionRepository {
  /**
   * Upsert de uno o más pronósticos, todo o nada, en una transacción con el torneo bloqueado
   * (no se cuela un pronóstico después de cargado el resultado). Editar no cambia la fecha de
   * creación (desempata el ranking). Si es el primer pronóstico del jugador, recalcula puestos.
   */
  abstract save(command: SavePredictionsCommand, guard: PredictionGuard): Promise<PredictionView[]>;
  /** Partidos del torneo (de una jornada o todos) con el pronóstico del jugador, si lo hay. */
  abstract listMine(tournamentId: UUID, userId: UUID, round: number | null): Promise<MyPredictions>;
}
