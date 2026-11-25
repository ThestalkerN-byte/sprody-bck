import { Injectable } from '@nestjs/common';
import { type UUID } from 'crypto';
import { offsetOf, type Page, type PageRequest } from '../../domain/shared/pagination.js';
import {
  JoinRequestListingRepository,
  type JoinRequestRow,
  type JoinRequestSearchCriteria,
} from '../../domain/tournament-join-request/join-request-listing.js';
import {
  toTournamentJoinRequest,
  type TournamentJoinRequestModel,
} from '../../domain/tournament-join-request/tournamentJoinRequest.model.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { containsPattern } from './sql-like.js';

/**
 * Listado de solicitudes del backoffice (solo gestores). Consulta literal, sin interpolar.
 * Parámetros: $1 torneo, $2 estado o null (todas), $3 patrón ILIKE escapado (nombre, apellido,
 * "nombre apellido" o email) o null, $4 LIMIT, $5 OFFSET. Orden FIFO estable
 * (índice torneo_solicitudes_torneo_estado_fecha_idx).
 */
const LIST_SQL = `
  SELECT s.id, s.torneo_id, s.usuario_id, s.estado, s.solicitada_en, s.resuelta_en, s.resuelta_por,
         u.nombre, u.apellido, u.email,
         count(*) OVER() AS total
  FROM torneo_solicitudes s
  JOIN usuarios u ON u.id = s.usuario_id
  WHERE s.torneo_id = $1
    AND ($2::text IS NULL OR s.estado = $2)
    AND ($3::text IS NULL
      OR u.nombre ILIKE $3 ESCAPE '\\'
      OR u.apellido ILIKE $3 ESCAPE '\\'
      OR (u.nombre || ' ' || COALESCE(u.apellido, '')) ILIKE $3 ESCAPE '\\'
      OR u.email ILIKE $3 ESCAPE '\\')
  ORDER BY s.solicitada_en ASC, s.id ASC
  LIMIT $4 OFFSET $5`;

/** Total barato para una página fuera de rango sin búsqueda. */
const COUNT_SQL = `
  SELECT count(*) AS total FROM torneo_solicitudes
  WHERE torneo_id = $1 AND ($2::text IS NULL OR estado = $2)`;

interface ListRow extends TournamentJoinRequestModel {
  nombre: string;
  apellido: string | null;
  email: string;
  total: number | string;
}

function toRow(row: ListRow): JoinRequestRow {
  return {
    request: toTournamentJoinRequest(row),
    requester: {
      id: row.usuario_id as UUID,
      firstName: row.nombre,
      lastName: row.apellido,
      email: row.email,
    },
  };
}

@Injectable()
export class PgJoinRequestListingRepository extends JoinRequestListingRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async list(
    tournamentId: UUID,
    criteria: JoinRequestSearchCriteria,
    request: PageRequest,
  ): Promise<Page<JoinRequestRow>> {
    const filters = [
      tournamentId,
      criteria.status ?? null,
      criteria.text ? containsPattern(criteria.text) : null,
    ];
    const result = await this.db.query<ListRow>(LIST_SQL, [
      ...filters,
      request.limit,
      offsetOf(request),
    ]);
    let total = Number(result.rows[0]?.total ?? 0);
    if (result.rows.length === 0 && request.page > 1) {
      if (!criteria.text) {
        const count = await this.db.query<{ total: string | number }>(COUNT_SQL, [
          tournamentId,
          criteria.status ?? null,
        ]);
        total = Number(count.rows[0]?.total ?? 0);
      } else {
        const first = await this.db.query<ListRow>(LIST_SQL, [...filters, 1, 0]);
        total = Number(first.rows[0]?.total ?? 0);
      }
    }
    return {
      items: result.rows.map(toRow),
      total,
      page: request.page,
      limit: request.limit,
    };
  }
}
