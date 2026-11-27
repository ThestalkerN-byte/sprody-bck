import { type UUID } from 'crypto';
import { type MatchStatus } from './iMatch.js';

/**
 * Registro de un partido eliminado. Sin emails, nombres de usuarios ni marcadores pronosticados:
 * alcanza para responder "¿qué pasó con mi pronóstico de la Fecha 3?".
 */
export interface MatchDeletionAuditEntry {
  tournamentId: UUID;
  matchId: UUID;
  round: number;
  homeTeamId: UUID;
  awayTeamId: UUID;
  status: MatchStatus;
  date: Date | null;
  deletedPredictions: number;
  updatedStandings: number;
  actorId: UUID;
  at: Date;
}

/** Puerto para auditar bajas de partidos (solo las exitosas). */
export abstract class MatchDeletionAudit {
  abstract record(entry: MatchDeletionAuditEntry): void;
}
