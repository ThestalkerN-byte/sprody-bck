import { type UUID } from 'crypto';
import {
  UserSearchRepository,
  type UserSearchMode,
  type UserSearchRow,
} from '../../domain/abstract/users/user-search.js';

/** Máximo de resultados para SADMIN (y del parámetro `limit`). */
export const MAX_USER_SEARCH_LIMIT = 20;
/** Máximo de resultados para ADMIN: se recorta sin error para acotar la enumeración. */
export const MAX_RESTRICTED_USER_SEARCH_LIMIT = 10;

export interface UserSearchActor {
  userId: UUID;
  roles: string[];
}

export interface UserSearchResult {
  mode: UserSearchMode;
  items: UserSearchRow[];
  limit: number;
  /** Hay más coincidencias que `limit` (se pide una fila extra; no se expone un total). */
  hasMore: boolean;
}

/**
 * Buscador general de usuarios (GET /usuarios). El acceso por rol (ADMIN o SADMIN) lo resuelve
 * @Roles en el controller; acá se decide el modo: SADMIN busca en modo `full`, cualquier otro
 * (ADMIN) en modo `restricted`. El usuario que busca nunca aparece en los resultados.
 */
export class SearchUsers {
  constructor(private readonly users: UserSearchRepository) {}

  async execute(actor: UserSearchActor, query: { text: string; limit: number }): Promise<UserSearchResult> {
    const mode: UserSearchMode = actor.roles.includes('SADMIN') ? 'full' : 'restricted';
    const max = mode === 'full' ? MAX_USER_SEARCH_LIMIT : MAX_RESTRICTED_USER_SEARCH_LIMIT;
    const limit = Math.min(query.limit, max);
    const rows = await this.users.search(
      { text: query.text.trim(), mode, excludeUserId: actor.userId },
      limit + 1,
    );
    return { mode, items: rows.slice(0, limit), limit, hasMore: rows.length > limit };
  }
}
