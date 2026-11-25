import { type Queryable } from './tournament-lock.js';

/**
 * Escritura de la tabla `posiciones`. Todas estas funciones se llaman dentro de una transacción
 * que ya tomó `lockTournament`, así dos recálculos del mismo torneo nunca se cruzan.
 *
 * Dos pasos:
 * 1. Totales (`recalcTotals`): puntos = suma de `pronosticos.puntos_obtenidos` (los escribe la
 *    carga de resultados con la regla del dominio, ver domain/prediction/scoring.ts), más aciertos
 *    exactos, aciertos de ganador, evaluados y el primer pronóstico.
 * 2. Puestos (`recalcPlaces`): RANK por puntos, aciertos exactos y primer pronóstico; los
 *    empatados comparten puesto (1, 1, 3) y reciben premio todos los que quedan dentro del corte.
 *    El RANK se hace en SQL (no en TS) porque compara timestamps con precisión de microsegundos.
 */

/** $1 torneo, $2 usuario o null (todos los participantes). */
const RECALC_TOTALS_SQL = `
  WITH m AS (
    SELECT tp.usuario_id,
           COALESCE(SUM(pr.puntos_obtenidos) FILTER (WHERE pa.estado = 'jugado'), 0)::int AS puntos,
           (COUNT(pr.id) FILTER (WHERE pa.estado = 'jugado'
                                  AND pr.marcador_local = pa.marcador_local
                                  AND pr.marcador_visitante = pa.marcador_visitante))::int AS aciertos,
           (COUNT(pr.id) FILTER (WHERE pa.estado = 'jugado'
                                  AND sign(pr.marcador_local - pr.marcador_visitante)
                                    = sign(pa.marcador_local - pa.marcador_visitante)))::int AS aciertos_ganador,
           (COUNT(pr.id) FILTER (WHERE pa.estado = 'jugado'))::int AS pronosticos_evaluados,
           MIN(pr.created_at) AS primer_pronostico
    FROM torneo_participantes tp
    LEFT JOIN (pronosticos pr
               JOIN partidos pa ON pa.id = pr.partido_id
               JOIN rondas r ON r.id = pa.ronda_id AND r.torneo_id = $1)
           ON pr.usuario_id = tp.usuario_id
    WHERE tp.torneo_id = $1 AND ($2::uuid IS NULL OR tp.usuario_id = $2)
    GROUP BY tp.usuario_id
  )
  INSERT INTO posiciones (torneo_id, usuario_id, puntos, aciertos, aciertos_ganador,
                          pronosticos_evaluados, primer_pronostico)
  SELECT $1, m.usuario_id, m.puntos, m.aciertos, m.aciertos_ganador, m.pronosticos_evaluados,
         m.primer_pronostico
  FROM m
  ON CONFLICT (torneo_id, usuario_id) DO UPDATE
    SET puntos = EXCLUDED.puntos,
        aciertos = EXCLUDED.aciertos,
        aciertos_ganador = EXCLUDED.aciertos_ganador,
        pronosticos_evaluados = EXCLUDED.pronosticos_evaluados,
        primer_pronostico = EXCLUDED.primer_pronostico
    WHERE (posiciones.puntos, posiciones.aciertos, posiciones.aciertos_ganador,
           posiciones.pronosticos_evaluados, posiciones.primer_pronostico)
          IS DISTINCT FROM
          (EXCLUDED.puntos, EXCLUDED.aciertos, EXCLUDED.aciertos_ganador,
           EXCLUDED.pronosticos_evaluados, EXCLUDED.primer_pronostico)
  RETURNING id`;

/** $1 torneo. Solo escribe las filas cuyo puesto o premio cambió. */
const RECALC_PLACES_SQL = `
  WITH rk AS (
    SELECT po.id,
           (RANK() OVER (ORDER BY po.puntos DESC, po.aciertos DESC,
                                  po.primer_pronostico ASC NULLS LAST))::int AS puesto
    FROM posiciones po
    WHERE po.torneo_id = $1
  )
  UPDATE posiciones po
  SET puesto = rk.puesto,
      recibe_premio = rk.puesto <= t.puestos_con_premio
  FROM rk, torneos t
  WHERE po.id = rk.id
    AND t.id = $1
    AND (po.puesto, po.recibe_premio) IS DISTINCT FROM (rk.puesto, rk.puesto <= t.puestos_con_premio)
  RETURNING po.id`;

/**
 * Registra el primer pronóstico del jugador en el torneo ($3 = ids de los pronósticos recién
 * creados). La fecha se lee de la base para conservar los microsegundos (un Date de JS los
 * pierde y desempataría distinto que MIN(created_at)). Devuelve fila solo si el valor cambió.
 */
const TOUCH_FIRST_PREDICTION_SQL = `
  INSERT INTO posiciones (torneo_id, usuario_id, primer_pronostico)
  SELECT $1, $2, MIN(created_at) FROM pronosticos WHERE id = ANY($3::uuid[])
  ON CONFLICT (torneo_id, usuario_id) DO UPDATE
    SET primer_pronostico = EXCLUDED.primer_pronostico
    WHERE posiciones.primer_pronostico IS NULL
       OR posiciones.primer_pronostico > EXCLUDED.primer_pronostico
  RETURNING id`;

/** Recalcula los totales de todo el torneo o de un participante. Devuelve los ids que cambiaron. */
export async function recalcTotals(
  client: Queryable,
  tournamentId: string,
  userId: string | null = null,
): Promise<string[]> {
  const result = await client.query<{ id: string }>(RECALC_TOTALS_SQL, [tournamentId, userId]);
  return result.rows.map((r) => r.id);
}

/** Recalcula puestos y premios del torneo. Devuelve los ids que cambiaron. */
export async function recalcPlaces(client: Queryable, tournamentId: string): Promise<string[]> {
  const result = await client.query<{ id: string }>(RECALC_PLACES_SQL, [tournamentId]);
  return result.rows.map((r) => r.id);
}

/** Totales del participante (fila nueva en cero si recién se suma) y puestos del torneo. */
export async function syncParticipantStanding(
  client: Queryable,
  tournamentId: string,
  userId: string,
): Promise<void> {
  await recalcTotals(client, tournamentId, userId);
  await recalcPlaces(client, tournamentId);
}

/** Actualiza el primer pronóstico del jugador y, si cambió, los puestos (cambia el desempate). */
export async function touchFirstPrediction(
  client: Queryable,
  tournamentId: string,
  userId: string,
  createdPredictionIds: string[],
): Promise<boolean> {
  if (createdPredictionIds.length === 0) return false;
  const result = await client.query(TOUCH_FIRST_PREDICTION_SQL, [
    tournamentId,
    userId,
    createdPredictionIds,
  ]);
  if (result.rows.length === 0) return false;
  await recalcPlaces(client, tournamentId);
  return true;
}
