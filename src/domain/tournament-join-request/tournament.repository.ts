import { UUID } from 'crypto';
import { type Page, type PageRequest } from '../shared/pagination.js';
import { Tournament } from '../tournament/tournament.js';
import {
  type TournamentCard,
  type TournamentSearchCriteria,
} from '../tournament/tournament-search.js';

export interface TournamentUsage {
  participants: boolean;
  teams: boolean;
  matches: boolean;
  /** Algún partido ya jugado: desde ahí no se cambian premios (D8). */
  playedMatches: boolean;
}

/** Lo que el caso de uso leyó antes del lock y valida contra la base bajo el lock. */
export type TournamentUpdateSnapshot = Pick<Tournament, 'visibility' | 'entryFee' | 'transferAlias'>;

export abstract class TournamentRepository {
  abstract findById(id: UUID): Promise<Tournament | null>;
  abstract findByInvitationToken(token: string): Promise<Tournament | null>;
  abstract setInvitationToken(tournamentId: UUID, token: string): Promise<void>;
  /** Guarda el torneo, copia las reglas de su plantilla y genera sus rondas, todo en una transacción. */
  abstract create(tournament: Tournament): Promise<void>;
  /**
   * Guarda el torneo editado. `rounds` indica el cambio de cantidad de rondas
   * (de `from` a `to`); agregar o borrar rondas va en la misma transacción.
   * Si cambian los puestos con premio, revalida que no haya partidos jugados y recalcula
   * `posiciones.recibe_premio` en la misma transacción.
   * Con `templateChanged`, revalida bajo el lock que no haya partidos jugados (409) y reemplaza
   * las reglas copiadas del torneo por las de la plantilla nueva (ninguna si quedó sin plantilla).
   * Sin `templateChanged`, la plantilla no se escribe: queda la que tiene la base bajo el lock
   * (`tournament` puede venir de una lectura anterior a un cambio de plantilla en paralelo).
   * Con `before` (visibilidad e inscripción de la lectura previa al lock): si bajo el lock la base
   * ya no coincide (un PATCH en paralelo cambió la visibilidad, el costo o el alias), responde 409
   * en vez de pisar ese cambio con datos viejos (por ejemplo, volver a privado con alias un torneo
   * que se acaba de pasar a público). Si este cambio no toca la visibilidad, conserva el token de
   * invitación de la base (no revive un link reemplazado en paralelo).
   */
  abstract update(
    tournament: Tournament,
    rounds: { from: number; to: number } | null,
    options?: { templateChanged?: boolean; before?: TournamentUpdateSnapshot },
  ): Promise<void>;
  abstract usage(tournamentId: UUID): Promise<TournamentUsage>;
  /**
   * Pasa el torneo a 'finalizado' (definitivo), bajo el lock del torneo. En la misma transacción
   * rechaza las solicitudes de ingreso pendientes (resueltas por `resolverId`). Un torneo sin
   * partidos también se puede finalizar (decisión de producto). Lanza TournamentNotFoundError,
   * TournamentAlreadyFinishedError o TournamentHasPendingMatchesError.
   */
  abstract finish(tournamentId: UUID, resolverId: UUID): Promise<void>;
  /** Listado paginado para la grilla, ordenado por creación (más nuevo primero). */
  abstract search(
    criteria: TournamentSearchCriteria,
    page: PageRequest,
  ): Promise<Page<TournamentCard>>;
}
