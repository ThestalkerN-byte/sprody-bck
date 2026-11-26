import { type UUID } from 'crypto';
import { type UserSearchMode } from './user-search.js';

/**
 * Registro de una búsqueda del modo `restricted` (ADMIN). No guarda el texto buscado: puede ser
 * un email o un nombre (datos personales). Alcanza con quién, cuánto y qué largo para detectar
 * barridos por prefijo (muchas búsquedas cortas seguidas de un mismo usuario).
 */
export interface UserSearchAuditEntry {
  userId: UUID;
  mode: UserSearchMode;
  textLength: number;
  resultCount: number;
  hasMore: boolean;
}

/** Puerto para auditar búsquedas de usuarios. */
export abstract class UserSearchAudit {
  abstract record(entry: UserSearchAuditEntry): void;
}
