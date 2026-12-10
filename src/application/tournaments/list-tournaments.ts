import { type UUID } from 'crypto';
import { type TournamentVisibility } from '../../domain/tournament/iTournament.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { type Page } from '../../domain/shared/pagination.js';
import {
  type TournamentCard,
  type TournamentListItem,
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
  city?: string;
  sportId?: UUID;
  visibility?: TournamentVisibility;
  /** Solo torneos donde el actor es organizador, supervisor o participante. */
  onlyMine?: boolean;
  /** Todos los torneos con todos sus datos; solo SADMIN. */
  all?: boolean;
}

/**
 * Lista torneos para la grilla.
 * - Explorar (sin `onlyMine` ni `all`): públicos y privados; no requiere sesión. Un privado del
 *   que el usuario no es miembro se devuelve reducido (id, nombre, deporte, visibilidad,
 *   participantes): alcanza para pedir ingreso sin exponer organizador ni datos del grupo.
 *   Con sesión (cualquier rol, d16) la tarjeta reducida suma costo y alias de inscripción para
 *   poder transferir; sin sesión no los trae (d7/d11).
 * - `onlyMine`: requiere sesión; torneos del actor, completos.
 * - `all`: requiere sesión y rol SADMIN; todos los torneos completos (acceso total).
 * `onlyMine` y `all` son excluyentes (400).
 */
export class ListTournaments {
  constructor(private readonly tournaments: TournamentRepository) {}

  async execute(
    actor: TournamentActor | null,
    query: ListTournamentsQuery,
  ): Promise<Page<TournamentListItem>> {
    if (query.onlyMine && query.all) {
      throwIfErrors([
        { field: 'todos', message: 'No se puede combinar con soloMisTorneos' },
      ]);
    }
    if (!actor && (query.onlyMine || query.all)) {
      throw new NotAuthenticatedError();
    }
    if (query.all && !actor?.roles.includes('SADMIN')) {
      throw new NotAllowedToListAllTournamentsError();
    }

    const text = query.search?.trim();
    const criteria: TournamentSearchCriteria = {
      text: text ? text : undefined,
      sportId: query.sportId,
      city: query.city?.trim() || undefined,
      visibility: query.visibility,
      memberUserId: query.onlyMine ? actor?.userId : undefined,
      viewerUserId: actor?.userId,
    };
    const page = await this.tournaments.search(criteria, {
      page: query.page,
      limit: query.limit,
    });
    const fullAccess = query.all === true;
    return {
      ...page,
      items: page.items.map((card) => toListItem(card, fullAccess, actor)),
    };
  }
}

function toListItem(
  card: TournamentCard,
  fullAccess: boolean,
  actor: TournamentActor | null,
): TournamentListItem {
  if (fullAccess || card.visibility === 'publico' || card.viewerIsMember) {
    // d25: el id de una plantilla personalizada solo lo ve su dueño (el organizador) o un SADMIN.
    // A Ana no se le muestra qué plantilla propia usa Beto, ni en un público ni siendo miembro.
    const seesTemplate =
      !card.templateIsCustom ||
      actor?.userId === card.organizerId ||
      actor?.roles.includes('SADMIN') === true;
    return { kind: 'full', card: seesTemplate ? card : { ...card, templateId: null } };
  }
  return {
    kind: 'restricted',
    card: {
      id: card.id,
      name: card.name,
      sportId: card.sportId,
      sportName: card.sportName,
      visibility: card.visibility,
      participantCount: card.participantCount,
      ...(actor
        ? { payment: { entryFee: card.entryFee, transferAlias: card.transferAlias } }
        : {}),
    },
  };
}
