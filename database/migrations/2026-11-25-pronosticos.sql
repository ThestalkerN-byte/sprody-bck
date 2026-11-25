-- Migración manual e idempotente (se puede correr más de una vez) para bases ya creadas.
-- Pronósticos, carga de resultados y tabla de posiciones escrita (openspec/changes/pronosticos-torneo).
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/2026-11-25-pronosticos.sql
--
-- IMPORTANTE: correrla con la API detenida. Los backfills reescriben pronosticos y posiciones de
-- todos los torneos en una sola transacción. Igual se toma un lock sobre torneos (ver abajo) para
-- que, si la API sigue corriendo, una carga de resultados o un pronóstico espere a que termine en
-- lugar de pisarse con los totales que calcula el backfill.

BEGIN;

-- D9: auditoría de quién cargó o corrigió el resultado.
ALTER TABLE partidos ADD COLUMN IF NOT EXISTS resultado_cargado_por uuid;
ALTER TABLE partidos ADD COLUMN IF NOT EXISTS resultado_cargado_en timestamptz;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'partidos_resultado_cargado_por_fk') THEN
    -- NOT VALID: agrega la FK sin recorrer partidos con un lock fuerte; VALIDATE la verifica
    -- después con un lock más liviano (SHARE UPDATE EXCLUSIVE). La columna es nueva y está en NULL,
    -- así que la validación no puede fallar.
    ALTER TABLE partidos ADD CONSTRAINT partidos_resultado_cargado_por_fk
      FOREIGN KEY (resultado_cargado_por) REFERENCES usuarios (id) ON DELETE SET NULL NOT VALID;
  END IF;
END $$;
-- Idempotente: validar una FK ya válida no hace nada.
ALTER TABLE partidos VALIDATE CONSTRAINT partidos_resultado_cargado_por_fk;
CREATE INDEX IF NOT EXISTS partidos_resultado_cargado_por_idx ON partidos (resultado_cargado_por);
COMMENT ON COLUMN partidos.resultado_cargado_por IS 'Auditoria: quien cargo o corrigio el resultado por ultima vez.';
COMMENT ON COLUMN partidos.resultado_cargado_en IS 'Auditoria: cuando se cargo o corrigio el resultado por ultima vez.';

-- D10: columnas para leer el ranking desde posiciones sin cambiar la respuesta.
ALTER TABLE posiciones ADD COLUMN IF NOT EXISTS aciertos_ganador integer NOT NULL DEFAULT 0;
ALTER TABLE posiciones ADD COLUMN IF NOT EXISTS pronosticos_evaluados integer NOT NULL DEFAULT 0;
ALTER TABLE posiciones ADD COLUMN IF NOT EXISTS primer_pronostico timestamptz;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'posiciones_aciertos_ganador_ck') THEN
    ALTER TABLE posiciones ADD CONSTRAINT posiciones_aciertos_ganador_ck CHECK (aciertos_ganador >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'posiciones_pronosticos_evaluados_ck') THEN
    ALTER TABLE posiciones ADD CONSTRAINT posiciones_pronosticos_evaluados_ck CHECK (pronosticos_evaluados >= 0);
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS posiciones_torneo_puesto_idx ON posiciones (torneo_id, puesto);
COMMENT ON TABLE posiciones IS 'Tabla de posiciones del torneo: una fila por participante. Los totales se recalculan al cargar el resultado de un partido; el puesto tambien al sumarse un participante y al cargar su primer pronostico.';
COMMENT ON COLUMN posiciones.aciertos_ganador IS 'Pronosticos que acertaron ganador o empate (incluye los exactos).';
COMMENT ON COLUMN posiciones.pronosticos_evaluados IS 'Pronosticos de partidos ya jugados.';
COMMENT ON COLUMN posiciones.primer_pronostico IS 'Primer pronostico cargado en el torneo. Tercer criterio de desempate.';

-- Mutex global de la migración. La API serializa las escrituras de un torneo con
-- SELECT ... FROM torneos FOR NO KEY UPDATE (lockTournament), que toma ROW SHARE sobre la tabla.
-- EXCLUSIVE es el modo más liviano que choca con ROW SHARE (SHARE ROW EXCLUSIVE no alcanza):
-- frena pronósticos, resultados y altas hasta el COMMIT, y sigue dejando leer torneos.
LOCK TABLE torneos IN EXCLUSIVE MODE;

-- Backfill 1: puntos de pronósticos de partidos ya jugados (misma regla que
-- src/domain/prediction/scoring.ts: exacto -> resultado_exacto; si no, ganador/empate ->
-- acierto_ganador; no acumulativo; regla ausente = 0). Solo participantes actuales.
WITH reglas AS (
  SELECT t.id AS torneo_id,
         COALESCE(MAX(rp.puntos) FILTER (WHERE rp.codigo = 'resultado_exacto'), 0) AS exacto,
         COALESCE(MAX(rp.puntos) FILTER (WHERE rp.codigo = 'acierto_ganador'), 0) AS ganador
  FROM torneos t
  LEFT JOIN torneo_reglas_puntuacion rp ON rp.torneo_id = t.id
  GROUP BY t.id
)
UPDATE pronosticos pr
SET puntos_obtenidos = CASE
      WHEN pr.marcador_local = pa.marcador_local AND pr.marcador_visitante = pa.marcador_visitante
        THEN rg.exacto
      WHEN sign(pr.marcador_local - pr.marcador_visitante) = sign(pa.marcador_local - pa.marcador_visitante)
        THEN rg.ganador
      ELSE 0
    END
FROM partidos pa
JOIN rondas r ON r.id = pa.ronda_id
JOIN reglas rg ON rg.torneo_id = r.torneo_id
WHERE pa.id = pr.partido_id
  AND pa.estado = 'jugado'
  AND EXISTS (SELECT 1 FROM torneo_participantes tp
              WHERE tp.torneo_id = r.torneo_id AND tp.usuario_id = pr.usuario_id)
  AND pr.puntos_obtenidos IS DISTINCT FROM CASE
      WHEN pr.marcador_local = pa.marcador_local AND pr.marcador_visitante = pa.marcador_visitante
        THEN rg.exacto
      WHEN sign(pr.marcador_local - pr.marcador_visitante) = sign(pa.marcador_local - pa.marcador_visitante)
        THEN rg.ganador
      ELSE 0
    END;

-- Backfill 2: una fila de posiciones por participante con sus totales (igual que recalcTotals).
WITH m AS (
  SELECT tp.torneo_id, tp.usuario_id,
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
             JOIN rondas r ON r.id = pa.ronda_id)
         ON pr.usuario_id = tp.usuario_id AND r.torneo_id = tp.torneo_id
  GROUP BY tp.torneo_id, tp.usuario_id
)
INSERT INTO posiciones (torneo_id, usuario_id, puntos, aciertos, aciertos_ganador,
                        pronosticos_evaluados, primer_pronostico)
SELECT torneo_id, usuario_id, puntos, aciertos, aciertos_ganador, pronosticos_evaluados, primer_pronostico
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
         EXCLUDED.pronosticos_evaluados, EXCLUDED.primer_pronostico);

-- Backfill 3: puestos y premios (igual que recalcPlaces), por torneo.
WITH rk AS (
  SELECT po.id,
         (RANK() OVER (PARTITION BY po.torneo_id
                       ORDER BY po.puntos DESC, po.aciertos DESC, po.primer_pronostico ASC NULLS LAST))::int AS puesto
  FROM posiciones po
  WHERE EXISTS (SELECT 1 FROM torneo_participantes tp
                WHERE tp.torneo_id = po.torneo_id AND tp.usuario_id = po.usuario_id)
)
UPDATE posiciones po
SET puesto = rk.puesto,
    recibe_premio = rk.puesto <= t.puestos_con_premio
FROM rk, torneos t
WHERE po.id = rk.id
  AND t.id = po.torneo_id
  AND (po.puesto, po.recibe_premio) IS DISTINCT FROM (rk.puesto, rk.puesto <= t.puestos_con_premio);

COMMIT;
