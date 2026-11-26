import { type UUID } from 'crypto';

/**
 * Modo de búsqueda del buscador general de usuarios (GET /usuarios):
 * - `full` (SADMIN): subcadena sobre email, nombre, apellido y "nombre apellido"; incluye inactivos.
 * - `restricted` (ADMIN): email exacto o prefijo de "nombre apellido"; solo activos. No permite
 *   descubrir emails que el ADMIN no conozca.
 */
export type UserSearchMode = 'full' | 'restricted';

export interface UserSearchCriteria {
  text: string;
  /** Usuario que busca: se excluye de los resultados. */
  excludeUserId: UUID;
}

/** Fila del modo `full` (SADMIN): todos los datos administrativos del usuario. */
export interface FullUserSearchRow {
  id: UUID;
  firstName: string;
  lastName: string | null;
  email: string;
  roles: string[];
  active: boolean;
  supervisedTournamentId: UUID | null;
}

/**
 * Fila del modo `restricted` (ADMIN). Es un tipo distinto a propósito: no tiene roles, activo ni
 * supervisión, y `email` solo viene cuando coincidió exactamente con lo buscado (la consulta no
 * lee el email en otro caso). Así, pasar una fila restringida a un presenter del modo `full` no
 * compila, y un error en el presenter no puede filtrar datos que la base no devolvió.
 */
export interface RestrictedUserSearchRow {
  id: UUID;
  firstName: string;
  lastName: string | null;
  /** Email solo si coincidió exactamente (sin distinguir mayúsculas) con el texto buscado. */
  email: string | null;
}

/** Puerto de lectura del buscador de usuarios. Ordena por relevancia y devuelve hasta `limit` filas. */
export abstract class UserSearchRepository {
  abstract searchFull(criteria: UserSearchCriteria, limit: number): Promise<FullUserSearchRow[]>;
  abstract searchRestricted(criteria: UserSearchCriteria, limit: number): Promise<RestrictedUserSearchRow[]>;
}
