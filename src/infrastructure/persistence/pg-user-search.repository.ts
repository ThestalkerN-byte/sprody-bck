import { Injectable } from '@nestjs/common';
import { type UUID } from 'crypto';
import {
  UserSearchRepository,
  type UserSearchCriteria,
  type UserSearchRow,
} from '../../domain/abstract/users/user-search.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { containsPattern, prefixPattern } from './sql-like.js';

/**
 * Modo `full` (SADMIN): subcadena sobre email, nombre, apellido y "nombre apellido", incluye
 * inactivos. Relevancia: 0 email exacto, 1 email que empieza con el texto, 2 nombre / apellido /
 * "nombre apellido" que empieza con el texto, 3 resto de subcadenas.
 * Parámetros: $1 texto, $2 patrón contiene, $3 patrón prefijo, $4 usuario excluido, $5 LIMIT.
 * La expresión "nombre apellido" es la misma que el índice usuarios_nombre_completo_trgm_idx.
 */
const SEARCH_FULL_SQL = `
  SELECT u.id, u.nombre, u.apellido, u.email, u.activo,
         ARRAY(SELECT r.nombre FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id
               WHERE ur.usuario_id = u.id ORDER BY r.nombre) AS roles,
         (SELECT ts.torneo_id FROM torneo_supervisores ts WHERE ts.usuario_id = u.id LIMIT 1) AS supervisa_torneo_id,
         (lower(u.email) = lower($1)) AS email_exacto,
         CASE
           WHEN lower(u.email) = lower($1) THEN 0
           WHEN u.email ILIKE $3 ESCAPE '\\' THEN 1
           WHEN u.nombre ILIKE $3 ESCAPE '\\'
             OR u.apellido ILIKE $3 ESCAPE '\\'
             OR (u.nombre || ' ' || COALESCE(u.apellido, '')) ILIKE $3 ESCAPE '\\' THEN 2
           ELSE 3
         END AS rank
  FROM usuarios u
  WHERE u.id <> $4
    AND (u.email ILIKE $2 ESCAPE '\\'
      OR u.nombre ILIKE $2 ESCAPE '\\'
      OR u.apellido ILIKE $2 ESCAPE '\\'
      OR (u.nombre || ' ' || COALESCE(u.apellido, '')) ILIKE $2 ESCAPE '\\')
  ORDER BY rank, lower(u.nombre), lower(u.apellido) NULLS LAST, u.id
  LIMIT $5`;

/**
 * Modo `restricted` (ADMIN): solo activos; email exacto (sin distinguir mayúsculas) o prefijo de
 * "nombre apellido". Nunca subcadena ni prefijo de email: no permite descubrir emails.
 * Parámetros: $1 texto, $2 patrón prefijo, $3 usuario excluido, $4 LIMIT.
 */
const SEARCH_RESTRICTED_SQL = `
  SELECT u.id, u.nombre, u.apellido, u.email, u.activo,
         ARRAY(SELECT r.nombre FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id
               WHERE ur.usuario_id = u.id ORDER BY r.nombre) AS roles,
         (SELECT ts.torneo_id FROM torneo_supervisores ts WHERE ts.usuario_id = u.id LIMIT 1) AS supervisa_torneo_id,
         (lower(u.email) = lower($1)) AS email_exacto,
         CASE WHEN lower(u.email) = lower($1) THEN 0 ELSE 2 END AS rank
  FROM usuarios u
  WHERE u.activo
    AND u.id <> $3
    AND (lower(u.email) = lower($1)
      OR (u.nombre || ' ' || COALESCE(u.apellido, '')) ILIKE $2 ESCAPE '\\')
  ORDER BY rank, lower(u.nombre), lower(u.apellido) NULLS LAST, u.id
  LIMIT $4`;

interface SearchRow {
  id: UUID;
  nombre: string;
  apellido: string | null;
  email: string;
  activo: boolean;
  roles: string[] | null;
  supervisa_torneo_id: UUID | null;
  email_exacto: boolean;
}

function toRow(row: SearchRow): UserSearchRow {
  return {
    id: row.id,
    firstName: row.nombre,
    lastName: row.apellido,
    email: row.email,
    roles: row.roles ?? [],
    active: row.activo === true,
    supervisedTournamentId: row.supervisa_torneo_id,
    exactEmailMatch: row.email_exacto === true,
  };
}

@Injectable()
export class PgUserSearchRepository extends UserSearchRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async search(criteria: UserSearchCriteria, limit: number): Promise<UserSearchRow[]> {
    const { text, mode, excludeUserId } = criteria;
    const result =
      mode === 'full'
        ? await this.db.query<SearchRow>(SEARCH_FULL_SQL, [
            text,
            containsPattern(text),
            prefixPattern(text),
            excludeUserId,
            limit,
          ])
        : await this.db.query<SearchRow>(SEARCH_RESTRICTED_SQL, [text, prefixPattern(text), excludeUserId, limit]);
    return result.rows.map(toRow);
  }
}
