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
 * Ranking en vivo (v1, ver PENDIENTES.md). Consulta literal, sin interpolar.
 * Parámetros: $1 torneo, $2 patrón ILIKE escapado (nombre/apellido) o null,
 * $3 email exacto (solo gestores) o null, $4 LIMIT, $5 OFFSET.
 * 1) métricas de TODOS los participantes, 2) RANK sobre el ranking completo,
 * 3) recién después se filtra por la búsqueda: el usuario buscado conserva su puesto.
 * Puntos: se calculan en vivo desde los marcadores de partidos 'jugado' y las reglas
 * del torneo (torneo_reglas_puntuacion). Un resultado exacto suma los puntos de
 * 'resultado_exacto'; si no es exacto pero acierta ganador/empate suma 'acierto_ganador'
 * (no acumulativo). No depende de pronosticos.puntos_obtenidos.
 * Desempate: puntos, aciertos exactos y el primer pronóstico cargado en el torneo
 * (incluye pronósticos de partidos pendientes; ver design.md).
 * El email se usa solo para filtrar; nunca se selecciona.
 */
const RANKING_SQL = `
  WITH reglas AS (
    SELECT COALESCE(MAX(puntos) FILTER (WHERE codigo = 'resultado_exacto'), 0) AS exacto,
           COALESCE(MAX(puntos) FILTER (WHERE codigo = 'acierto_ganador'), 0) AS ganador
    FROM torneo_reglas_puntuacion
    WHERE torneo_id = $1
  ),
  metricas AS (
    SELECT tp.usuario_id,
           COALESCE(SUM(
             CASE
               WHEN pr.marcador_local = pa.marcador_local
                AND pr.marcador_visitante = pa.marcador_visitante THEN rg.exacto
               WHEN sign(pr.marcador_local - pr.marcador_visitante)
                  = sign(pa.marcador_local - pa.marcador_visitante) THEN rg.ganador
               ELSE 0
             END) FILTER (WHERE pa.estado = 'jugado'), 0)::int AS puntos,
           COUNT(pr.id) FILTER (WHERE pa.estado = 'jugado'
                              AND pr.marcador_local = pa.marcador_local
                              AND pr.marcador_visitante = pa.marcador_visitante)::int AS aciertos_exactos,
           COUNT(pr.id) FILTER (WHERE pa.estado = 'jugado'
                              AND sign(pr.marcador_local - pr.marcador_visitante)
                                = sign(pa.marcador_local - pa.marcador_visitante))::int AS aciertos_ganador,
           COUNT(pr.id) FILTER (WHERE pa.estado = 'jugado')::int AS pronosticos_evaluados,
           MIN(pr.created_at) AS primer_pronostico
    FROM torneo_participantes tp
    LEFT JOIN (pronosticos pr
               JOIN partidos pa ON pa.id = pr.partido_id
               JOIN rondas r ON r.id = pa.ronda_id AND r.torneo_id = $1)
           ON pr.usuario_id = tp.usuario_id
    CROSS JOIN reglas rg
    WHERE tp.torneo_id = $1
    GROUP BY tp.usuario_id, rg.exacto, rg.ganador
  ),
  ranking AS (
    SELECT m.*, RANK() OVER (ORDER BY m.puntos DESC, m.aciertos_exactos DESC,
                                      m.primer_pronostico ASC NULLS LAST) AS posicion
    FROM metricas m
  )
  SELECT rk.posicion::int AS posicion, u.id, u.nombre, u.apellido, rk.puntos,
         rk.aciertos_exactos, rk.aciertos_ganador, rk.pronosticos_evaluados,
         count(*) OVER() AS total
  FROM ranking rk
  JOIN usuarios u ON u.id = rk.usuario_id
  WHERE ($2::text IS NULL AND $3::text IS NULL)
     OR u.nombre ILIKE $2 ESCAPE '\\'
     OR u.apellido ILIKE $2 ESCAPE '\\'
     OR (u.nombre || ' ' || COALESCE(u.apellido, '')) ILIKE $2 ESCAPE '\\'
     OR lower(u.email) = lower($3)
  ORDER BY rk.posicion, u.apellido NULLS LAST, u.nombre, u.id
  LIMIT $4 OFFSET $5`;

/** Total barato para una página fuera de rango sin búsqueda: no agrega pronósticos. */
const PARTICIPANTS_COUNT_SQL = `
  SELECT count(*) AS total FROM torneo_participantes WHERE torneo_id = $1`;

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
