import { type UUID } from 'crypto';
import { type TournamentVisibility } from '../../domain/tournament/iTournament.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { type Page } from '../../domain/shared/pagination.js';
import {
  type TournamentCard,
  type TournamentSearchCriteria,
} from '../../domain/tournament/tournament-search.js';
import { NotAuthenticatedError } from '../auth/errors.js';
import { throwIfErrors } from '../auth/validation.js';
import { NotAllowedToListAllTournamentsError } from './errors.js';
import { type TournamentActor } from './tournament-access.js';

export interface ListTournamentsQuery {
  page: number;
  limit: number;
  search?: string;
  sportId?: UUID;
  visibility?: TournamentVisibility;
  /** Solo torneos donde el actor es organizador, supervisor o participante. */
  onlyMine?: boolean;
  /** Todos los torneos sin restricción de pertenencia; solo SADMIN. */
  all?: boolean;
}

/**
 * Lista torneos para la grilla.
 * - Explorar (sin `onlyMine` ni `all`): públicos y privados (los privados se muestran
 *   para poder solicitar ingreso); no requiere sesión.
 * - `onlyMine`: requiere sesión; torneos del actor.
 * - `all`: requiere sesión y rol SADMIN.
 * `onlyMine` y `all` son excluyentes (400).
 */
export class ListTournaments {
  constructor(private readonly tournaments: TournamentRepository) {}

  async execute(
    actor: TournamentActor | null,
    query: ListTournamentsQuery,
  ): Promise<Page<TournamentCard>> {
    if (query.onlyMine && query.all) {
      throwIfErrors([
        { field: 'todos', message: 'No se puede combinar con soloMisTorneos' },
      ]);
    }
    if ((query.onlyMine || query.all) && !actor) {
      throw new NotAuthenticatedError();
    }
    if (query.all && !actor!.roles.includes('SADMIN')) {
      throw new NotAllowedToListAllTournamentsError();
    }

    const text = query.search?.trim();
    const criteria: TournamentSearchCriteria = {
      text: text ? text : undefined,
      sportId: query.sportId,
      visibility: query.visibility,
      memberUserId: query.onlyMine ? actor!.userId : undefined,
    };
    return this.tournaments.search(criteria, { page: query.page, limit: query.limit });
  }
}
