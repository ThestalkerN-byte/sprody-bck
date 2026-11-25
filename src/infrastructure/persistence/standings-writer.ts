import { scorePrediction, scoringRulesFromRows } from '../../domain/prediction/scoring.js';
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
      AND EXISTS (SELECT 1 FROM torneo_participantes tp
                  WHERE tp.torneo_id = po.torneo_id AND tp.usuario_id = po.usuario_id)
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

/**
 * Pronósticos del jugador ($2) en partidos jugados del torneo ($1), con el marcador real.
 * Mientras alguien no participa, la carga de resultados no puntúa sus pronósticos (el trigger
 * lo rechazaría), así que al volver pueden tener puntos viejos o NULL.
 */
const PLAYED_PREDICTIONS_OF_USER_SQL = `
  SELECT pr.id, pr.marcador_local, pr.marcador_visitante,
         pa.marcador_local AS real_local, pa.marcador_visitante AS real_visitante
  FROM pronosticos pr
  JOIN partidos pa ON pa.id = pr.partido_id AND pa.estado = 'jugado'
  JOIN rondas r ON r.id = pa.ronda_id AND r.torneo_id = $1
  WHERE pr.usuario_id = $2`;

const RULES_SQL = 'SELECT codigo, puntos FROM torneo_reglas_puntuacion WHERE torneo_id = $1';

/** Escribe puntos calculados en TS ($1 ids, $2 puntos); solo las filas que cambian. */
const SET_POINTS_SQL = `
  UPDATE pronosticos pr
  SET puntos_obtenidos = x.puntos
  FROM unnest($1::uuid[], $2::int[]) AS x(id, puntos)
  WHERE pr.id = x.id AND pr.puntos_obtenidos IS DISTINCT FROM x.puntos`;

/** $1 torneo. ¿Hay al menos un partido jugado? */
const HAS_PLAYED_MATCHES_SQL = `
  SELECT EXISTS (
    SELECT 1 FROM partidos pa JOIN rondas r ON r.id = pa.ronda_id
    WHERE r.torneo_id = $1 AND pa.estado = 'jugado'
  ) AS hay`;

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

/**
 * Vuelve a puntuar los pronósticos del jugador en partidos jugados, con la regla del dominio
 * (domain/prediction/scoring.ts). Se usa al (re)ingresar: los resultados cargados o corregidos
 * mientras no participaba no lo puntuaron.
 */
export async function rescoreParticipant(
  client: Queryable,
  tournamentId: string,
  userId: string,
): Promise<void> {
  const preds = await client.query<{
    id: string;
    marcador_local: number;
    marcador_visitante: number;
    real_local: number;
    real_visitante: number;
  }>(PLAYED_PREDICTIONS_OF_USER_SQL, [tournamentId, userId]);
  if (preds.rows.length === 0) return;
  const rulesRows = await client.query<{ codigo: string; puntos: number }>(RULES_SQL, [tournamentId]);
  const rules = scoringRulesFromRows(
    rulesRows.rows.map((r) => ({ code: r.codigo, points: Number(r.puntos) })),
  );
  const ids = preds.rows.map((p) => p.id);
  const points = preds.rows.map(
    (p) =>
      scorePrediction(
        { home: Number(p.marcador_local), away: Number(p.marcador_visitante) },
        { home: Number(p.real_local), away: Number(p.real_visitante) },
        rules,
      ).points,
  );
  await client.query(SET_POINTS_SQL, [ids, points]);
}

/**
 * Al sumarse (o volver) un participante: re-puntúa sus pronósticos de partidos jugados, recalcula
 * sus totales (fila nueva en cero si no tiene) y los puestos del torneo.
 */
export async function syncParticipantStanding(
  client: Queryable,
  tournamentId: string,
  userId: string,
): Promise<void> {
  await rescoreParticipant(client, tournamentId, userId);
  await recalcTotals(client, tournamentId, userId);
  await recalcPlaces(client, tournamentId);
}

/**
 * Actualiza el primer pronóstico del jugador y, si cambió, los puestos (cambia el desempate).
 * Mientras no haya partidos jugados todos tienen 0 puntos y 0 aciertos: el puesto solo
 * depende del primer pronóstico, y nadie lo lee para premios hasta el primer resultado, que
 * recalcula los puestos completos. Por eso se saltea el recálculo, que es O(participantes) y
 * se hace con el torneo bloqueado: sin esto, la ola de primeros pronósticos antes del cierre
 * deja en fila todas las escrituras del torneo.
 */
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
  const played = await client.query<{ hay: boolean }>(HAS_PLAYED_MATCHES_SQL, [tournamentId]);
  if (played.rows[0]?.hay) await recalcPlaces(client, tournamentId);
  return true;
}
