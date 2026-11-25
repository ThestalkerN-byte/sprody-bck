import { Injectable } from '@nestjs/common';
import { type UUID } from 'crypto';
import { offsetOf, type Page, type PageRequest } from '../../domain/shared/pagination.js';
import {
  ParticipantListingRepository,
  type ParticipantRow,
  type ParticipantSearchCriteria,
} from '../../domain/tournament-participant/participant-listing.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { containsPattern } from './sql-like.js';

/**
 * Listado de participantes del backoffice (solo gestores). Consulta literal, sin interpolar.
 * Parámetros: $1 torneo, $2 patrón ILIKE escapado (nombre, apellido, "nombre apellido" o email)
 * o null, $3 LIMIT, $4 OFFSET. Orden: alta más reciente primero (índice
 * torneo_participantes_torneo_fecha_idx).
 */
const LIST_SQL = `
  SELECT u.id, u.nombre, u.apellido, u.email, tp.fecha_alta,
         COALESCE(po.puntos, 0) AS puntos, po.puesto,
         (t.organizador_id = u.id) AS es_organizador,
         EXISTS (SELECT 1 FROM torneo_supervisores ts
                 WHERE ts.torneo_id = tp.torneo_id AND ts.usuario_id = u.id) AS es_supervisor,
         count(*) OVER() AS total
  FROM torneo_participantes tp
  JOIN torneos t ON t.id = tp.torneo_id
  JOIN usuarios u ON u.id = tp.usuario_id
  LEFT JOIN posiciones po ON po.torneo_id = tp.torneo_id AND po.usuario_id = tp.usuario_id
  WHERE tp.torneo_id = $1
    AND ($2::text IS NULL
      OR u.nombre ILIKE $2 ESCAPE '\\'
      OR u.apellido ILIKE $2 ESCAPE '\\'
      OR (u.nombre || ' ' || COALESCE(u.apellido, '')) ILIKE $2 ESCAPE '\\'
      OR u.email ILIKE $2 ESCAPE '\\')
  ORDER BY tp.fecha_alta DESC, u.id
  LIMIT $3 OFFSET $4`;

/** Total barato para una página fuera de rango sin búsqueda. */
const COUNT_SQL = `SELECT count(*) AS total FROM torneo_participantes WHERE torneo_id = $1`;

interface ListRow {
  id: UUID;
  nombre: string;
  apellido: string | null;
  email: string;
  fecha_alta: Date;
  puntos: number | string;
  puesto: number | null;
  es_organizador: boolean;
  es_supervisor: boolean;
  total: number | string;
}

function toRow(row: ListRow): ParticipantRow {
  return {
    user: { id: row.id, firstName: row.nombre, lastName: row.apellido, email: row.email },
    joinedAt: row.fecha_alta,
    points: Number(row.puntos),
    position: row.puesto === null ? null : Number(row.puesto),
    isOrganizer: row.es_organizador === true,
    isSupervisor: row.es_supervisor === true,
  };
}

@Injectable()
export class PgParticipantListingRepository extends ParticipantListingRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async list(
    tournamentId: UUID,
    criteria: ParticipantSearchCriteria,
    request: PageRequest,
  ): Promise<Page<ParticipantRow>> {
    const filters = [tournamentId, criteria.text ? containsPattern(criteria.text) : null];
    const result = await this.db.query<ListRow>(LIST_SQL, [
      ...filters,
      request.limit,
      offsetOf(request),
    ]);
    let total = Number(result.rows[0]?.total ?? 0);
    if (result.rows.length === 0 && request.page > 1) {
      if (!criteria.text) {
        const count = await this.db.query<{ total: string | number }>(COUNT_SQL, [tournamentId]);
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
