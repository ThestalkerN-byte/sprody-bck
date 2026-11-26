import { type UUID } from 'crypto';
import {
  UserSearchRepository,
  type FullUserSearchRow,
  type RestrictedUserSearchRow,
} from '../../domain/abstract/users/user-search.js';
import { UserSearchAudit } from '../../domain/abstract/users/user-search-audit.js';

/** Máximo de resultados para SADMIN (y del parámetro `limit`). */
export const MAX_USER_SEARCH_LIMIT = 20;
/** Máximo de resultados para ADMIN: se recorta sin error para acotar la enumeración. */
export const MAX_RESTRICTED_USER_SEARCH_LIMIT = 10;

export interface UserSearchActor {
  userId: UUID;
  roles: string[];
}

interface PageInfo {
  limit: number;
  /** Hay más coincidencias que `limit` (se pide una fila extra; no se expone un total). */
  hasMore: boolean;
}

/** Resultado discriminado por modo: cada modo tiene su tipo de fila. */
export type UserSearchResult =
  | (PageInfo & { mode: 'full'; items: FullUserSearchRow[] })
  | (PageInfo & { mode: 'restricted'; items: RestrictedUserSearchRow[] });

/**
 * Buscador general de usuarios (GET /usuarios). El acceso por rol (ADMIN o SADMIN) lo resuelve
 * @Roles en el controller; acá se decide el modo: SADMIN busca en modo `full`, cualquier otro
 * (ADMIN) en modo `restricted`. El usuario que busca nunca aparece en los resultados.
 * Las búsquedas del modo `restricted` se auditan (sin el texto buscado).
 */
export class SearchUsers {
  constructor(
    private readonly users: UserSearchRepository,
    private readonly audit: UserSearchAudit,
  ) {}

  async execute(actor: UserSearchActor, query: { text: string; limit: number }): Promise<UserSearchResult> {
    const text = query.text.trim();
    const criteria = { text, excludeUserId: actor.userId };

    if (actor.roles.includes('SADMIN')) {
      const limit = Math.min(query.limit, MAX_USER_SEARCH_LIMIT);
      const rows = await this.users.searchFull(criteria, limit + 1);
      return { mode: 'full', items: rows.slice(0, limit), limit, hasMore: rows.length > limit };
    }

    const limit = Math.min(query.limit, MAX_RESTRICTED_USER_SEARCH_LIMIT);
    const rows = await this.users.searchRestricted(criteria, limit + 1);
    const items = rows.slice(0, limit);
    const hasMore = rows.length > limit;
    this.audit.record({
      userId: actor.userId,
      mode: 'restricted',
      textLength: text.length,
      resultCount: items.length,
      hasMore,
    });
    return { mode: 'restricted', items, limit, hasMore };
  }
}
