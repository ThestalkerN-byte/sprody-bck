import { type UUID } from 'crypto';
import { type MatchStatus } from './iMatch.js';

/** Equipo de un torneo: `id` es el de `torneo_equipos` (el que referencian los partidos). */
export interface TeamRef {
  id: UUID;
  name: string;
}

/** Partido del fixture (proyección de lectura). */
export interface FixtureMatch {
  id: UUID;
  /** Número de fecha/jornada (ronda). */
  round: number;
  date: Date | null;
  status: MatchStatus;
  home: TeamRef;
  away: TeamRef;
  homeScore: number | null;
  awayScore: number | null;
}

export interface RoundSummary {
  number: number;
  matches: number;
  pending: number;
}

/** Una jornada del fixture más el resumen de todas, para el selector ◀ Fecha N ▶. */
export interface RoundFixture {
  round: number;
  rounds: RoundSummary[];
  matches: FixtureMatch[];
  /** Hora de la base, para calcular si los pronósticos siguen abiertos. */
  now: Date;
}

export interface CreateMatchCommand {
  tournamentId: UUID;
  round: number;
  homeTeamId: UUID;
  awayTeamId: UUID;
  date: Date | null;
}

/** `undefined` = no se cambia; `date: null` deja el partido sin fecha. */
export interface UpdateMatchCommand {
  tournamentId: UUID;
  matchId: UUID;
  homeTeamId?: UUID;
  awayTeamId?: UUID;
  date?: Date | null;
}

/** Baja de un partido. `deletePredictions` = el gestor confirmó borrar sus pronósticos. */
export interface DeleteMatchCommand {
  tournamentId: UUID;
  matchId: UUID;
  deletePredictions: boolean;
}

/** Estado del partido leído bajo el lock del torneo, para decidir si se puede borrar. */
export interface DeletableMatchSnapshot {
  matchId: UUID;
  status: MatchStatus;
  /** Pronósticos del partido (de cualquier jugador, participe o no del torneo). */
  predictions: number;
}

/** Valida dentro de la transacción si se puede borrar (lanza si no). `null` = no existe en el torneo. */
export type DeleteGuard = (snapshot: DeletableMatchSnapshot | null) => void;

export interface DeleteMatchSummary {
  /** Foto del partido previa al borrado (para la auditoría). */
  match: FixtureMatch;
  deletedPredictions: number;
  /** Filas de `posiciones` que cambiaron (totales o puesto). */
  updatedStandings: number;
}

/**
 * La jornada que se muestra por defecto: la primera con partidos pendientes; si no hay,
 * la última con partidos; si no hay partidos, la primera.
 */
export function defaultRound(rounds: RoundSummary[]): number | null {
  if (rounds.length === 0) return null;
  const pending = rounds.find((r) => r.pending > 0);
  if (pending) return pending.number;
  const withMatches = rounds.filter((r) => r.matches > 0);
  return (withMatches[withMatches.length - 1] ?? rounds[0]).number;
}
