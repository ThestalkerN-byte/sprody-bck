import { type UUID } from 'crypto';
import {
  type CreateMatchCommand,
  type DeleteGuard,
  type DeleteMatchCommand,
  type DeleteMatchSummary,
  type FixtureMatch,
  type RoundFixture,
  type TeamRef,
  type UpdateMatchCommand,
} from './fixture.js';

/**
 * Fixture de un torneo: equipos y partidos por fecha. Cada escritura toma el lock del torneo
 * (el mismo que la carga de resultados y los pronósticos) para no cruzarse con ellas.
 */
export abstract class FixtureRepository {
  /** Crea (o reutiliza por nombre) el equipo y lo suma al torneo. 409 si el nombre ya está. */
  abstract addTeam(tournamentId: UUID, name: string): Promise<TeamRef>;
  /**
   * Quita el equipo del torneo (la fila de `equipos` queda: se reutiliza por nombre) con el
   * torneo bloqueado. 404 si no es de ese torneo; 409 si juega algún partido del torneo.
   */
  abstract removeTeam(tournamentId: UUID, teamId: UUID): Promise<void>;
  abstract listTeams(tournamentId: UUID): Promise<TeamRef[]>;
  abstract createMatch(command: CreateMatchCommand): Promise<FixtureMatch>;
  /** Solo partidos pendientes y sin pronósticos. */
  abstract updateMatch(command: UpdateMatchCommand): Promise<FixtureMatch>;
  /**
   * Borra el partido (sus pronósticos caen por CASCADE) en una transacción con el torneo
   * bloqueado. La guardia decide con el estado leído bajo lock. Si se borraron pronósticos,
   * recalcula `posiciones` (el primer pronóstico desempata). La ronda queda aunque se vacíe.
   */
  abstract deleteMatch(command: DeleteMatchCommand, guard: DeleteGuard): Promise<DeleteMatchSummary>;
  /** `round` null = jornada por defecto. Devuelve null si la jornada no existe. */
  abstract roundFixture(tournamentId: UUID, round: number | null): Promise<RoundFixture | null>;
}
