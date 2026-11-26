import type { UserSearchResult } from '../application/users/search-users.js';
import type {
  FullUserSearchRow,
  RestrictedUserSearchRow,
} from '../domain/abstract/users/user-search.js';

/**
 * Resultado de GET /usuarios. Puede incluir el email, por eso es un *-admin.presenter.ts: el
 * endpoint exige @Roles('ADMIN') (SADMIN pasa por el guard).
 * - SADMIN (modo full): todos los campos.
 * - ADMIN (modo restricted): id, nombre y apellido; el email solo si coincidió exactamente con lo
 *   buscado (el ADMIN ya lo conocía). Sin roles, activo ni información de supervisión. Cada modo
 *   tiene su tipo de fila: una fila restringida no se puede pasar al presenter del modo full.
 */
export interface UserSearchItem {
  id: string;
  nombre: string;
  apellido: string | null;
  email: string | null;
  roles?: string[];
  activo?: boolean;
  supervisaTorneoId?: string | null;
}

export function toUserSearchItemFull(row: FullUserSearchRow): UserSearchItem {
  return {
    id: row.id,
    nombre: row.firstName,
    apellido: row.lastName,
    email: row.email,
    roles: row.roles,
    activo: row.active,
    supervisaTorneoId: row.supervisedTournamentId,
  };
}

export function toUserSearchItemRestricted(row: RestrictedUserSearchRow): UserSearchItem {
  return { id: row.id, nombre: row.firstName, apellido: row.lastName, email: row.email };
}

export function toUserSearchResponse(result: UserSearchResult) {
  const items =
    result.mode === 'full'
      ? result.items.map((r) => toUserSearchItemFull(r))
      : result.items.map((r) => toUserSearchItemRestricted(r));
  return { items, limit: result.limit, hayMas: result.hasMore };
}
