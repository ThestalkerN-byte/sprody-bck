import { type MatchStatus } from '../match/iMatch.js';

/**
 * Cierre de los pronósticos de un partido: lo que llegue primero entre el inicio del partido
 * y la fecha límite del torneo (se ignoran las que no están). Sin ninguna, no hay cierre por
 * fecha y se puede pronosticar hasta que el partido se juegue.
 */
export function predictionClosesAt(
  matchDate: Date | null,
  tournamentDeadline: Date | null,
): Date | null {
  const dates = [matchDate, tournamentDeadline].filter((d): d is Date => d !== null);
  if (dates.length === 0) return null;
  return new Date(Math.min(...dates.map((d) => d.getTime())));
}

/**
 * Abierto si el partido está pendiente y `now` es anterior al cierre (en el instante exacto del
 * cierre ya está cerrado). `now` debe ser la hora de la base, no la del proceso.
 */
export function isPredictionOpen(
  match: { status: MatchStatus; date: Date | null },
  tournamentDeadline: Date | null,
  now: Date,
): boolean {
  if (match.status !== 'pendiente') return false;
  const closesAt = predictionClosesAt(match.date, tournamentDeadline);
  return closesAt === null || now.getTime() < closesAt.getTime();
}
