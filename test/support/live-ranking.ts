/**
 * Oráculo de consistencia: la consulta del ranking EN VIVO (v1) que se usaba antes de leer de
 * `posiciones`. Calcula todo desde marcadores y reglas, sin depender de lo escrito por la carga
 * de resultados. test/posiciones-consistencia.pg-spec.ts compara su salida con la lectura de
 * `posiciones`: si coinciden, la tabla escrita respeta exactamente la misma regla.
 * Parámetros: $1 torneo, $2 patrón ILIKE o null, $3 email o null, $4 LIMIT, $5 OFFSET.
 */
export const LIVE_RANKING_SQL = `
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
