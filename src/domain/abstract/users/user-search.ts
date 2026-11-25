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
  mode: UserSearchMode;
  /** Usuario que busca: se excluye de los resultados. */
  excludeUserId: UUID;
}

export interface UserSearchRow {
  id: UUID;
  firstName: string;
  lastName: string | null;
  email: string;
  roles: string[];
  active: boolean;
  supervisedTournamentId: UUID | null;
  /** El email coincide exactamente (sin distinguir mayúsculas) con el texto buscado. */
  exactEmailMatch: boolean;
}

/** Puerto de lectura del buscador de usuarios. Ordena por relevancia y devuelve hasta `limit` filas. */
export abstract class UserSearchRepository {
  abstract search(criteria: UserSearchCriteria, limit: number): Promise<UserSearchRow[]>;
}
