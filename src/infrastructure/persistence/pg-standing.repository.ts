import { Injectable } from '@nestjs/common';
import { type UUID } from 'crypto';
import {
  offsetOf,
  type Page,
  type PageRequest,
} from '../../domain/shared/pagination.js';
import { StandingRepository } from '../../domain/standing/standing.repository.js';
import {
  type StandingRow,
  type StandingSearchCriteria,
} from '../../domain/standing/standing-ranking.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { containsPattern } from './sql-like.js';

/**
 * Ranking leído de `posiciones` (la escribe la carga de resultados, ver standings-writer.ts).
 * Consulta literal, sin interpolar. Parámetros: $1 torneo, $2 patrón ILIKE escapado
 * (nombre/apellido) o null, $3 email exacto (solo gestores) o null, $4 LIMIT, $5 OFFSET.
 * El puesto ya está guardado (RANK por puntos, aciertos exactos y primer pronóstico), así que la
 * búsqueda filtra sin cambiar la posición real. El email se usa solo para filtrar; nunca se
 * selecciona. Solo cuenta a los participantes actuales (join con torneo_participantes), aunque
 * el trigger de baja ya borra la fila de quien sale. Hasta la v1 esto se calculaba en vivo; esa consulta quedó como oráculo en
 * test/support/live-ranking.ts y test/posiciones-consistencia.pg-spec.ts prueba que coinciden.
 */
const RANKING_SQL = `
  SELECT po.puesto AS posicion, u.id, u.nombre, u.apellido, po.puntos,
         po.aciertos AS aciertos_exactos, po.aciertos_ganador, po.pronosticos_evaluados,
         count(*) OVER() AS total
  FROM posiciones po
  JOIN torneo_participantes tp ON tp.torneo_id = po.torneo_id AND tp.usuario_id = po.usuario_id
  JOIN usuarios u ON u.id = po.usuario_id
  WHERE po.torneo_id = $1
    AND (($2::text IS NULL AND $3::text IS NULL)
      OR u.nombre ILIKE $2 ESCAPE '\\'
      OR u.apellido ILIKE $2 ESCAPE '\\'
      OR (u.nombre || ' ' || COALESCE(u.apellido, '')) ILIKE $2 ESCAPE '\\'
      OR lower(u.email) = lower($3))
  ORDER BY po.puesto NULLS LAST, u.apellido NULLS LAST, u.nombre, u.id
  LIMIT $4 OFFSET $5`;

/** Total barato para una página fuera de rango sin búsqueda: una fila por participante. */
const PARTICIPANTS_COUNT_SQL = `
  SELECT count(*) AS total
  FROM posiciones po
  JOIN torneo_participantes tp ON tp.torneo_id = po.torneo_id AND tp.usuario_id = po.usuario_id
  WHERE po.torneo_id = $1`;

interface RankingRow {
  posicion: number;
  id: UUID;
  nombre: string;
  apellido: string | null;
  puntos: number;
  aciertos_exactos: number;
  aciertos_ganador: number;
  pronosticos_evaluados: number;
  total: string | number;
}

function toStandingRow(row: RankingRow): StandingRow {
  return {
    position: Number(row.posicion),
    user: { id: row.id, firstName: row.nombre, lastName: row.apellido },
    points: Number(row.puntos),
    exactHits: Number(row.aciertos_exactos),
    winnerHits: Number(row.aciertos_ganador),
    evaluated: Number(row.pronosticos_evaluados),
  };
}

@Injectable()
export class PgStandingRepository extends StandingRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async rank(
    tournamentId: UUID,
    criteria: StandingSearchCriteria,
    request: PageRequest,
  ): Promise<Page<StandingRow>> {
    const filters = [
      tournamentId,
      criteria.text ? containsPattern(criteria.text) : null,
      criteria.email ?? null,
    ];
    const result = await this.db.query<RankingRow>(RANKING_SQL, [
      ...filters,
      request.limit,
      offsetOf(request),
    ]);
    let total = Number(result.rows[0]?.total ?? 0);
    if (result.rows.length === 0 && request.page > 1) {
      if (!criteria.text && !criteria.email) {
        // Sin búsqueda, el total es la cantidad de participantes: no hace falta el ranking.
        const count = await this.db.query<{ total: string | number }>(
          PARTICIPANTS_COUNT_SQL,
          [tournamentId],
        );
        total = Number(count.rows[0]?.total ?? 0);
        return { items: [], total, page: request.page, limit: request.limit };
      }
      // Con búsqueda: se pide una fila con los mismos filtros solo para el total.
      const first = await this.db.query<RankingRow>(RANKING_SQL, [
        ...filters,
        1,
        0,
      ]);
      total = Number(first.rows[0]?.total ?? 0);
    }
    return {
      items: result.rows.map(toStandingRow),
      total,
      page: request.page,
      limit: request.limit,
    };
  }
}
