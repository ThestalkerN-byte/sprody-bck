-- Migración manual e idempotente (se puede correr más de una vez) para bases ya creadas.
-- Participantes confirmados, bajas y cierre del torneo (openspec/changes/participantes-torneo).
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/2026-11-25-participantes.sql
-- Requiere haber corrido antes 2026-11-25-pronosticos.sql.
--
-- Agregar una columna con DEFAULT constante no reescribe la tabla (PostgreSQL 11+), así que el
-- lock sobre torneos dura poco. Igual conviene correrla con la API detenida.

BEGIN;

ALTER TABLE torneos ADD COLUMN IF NOT EXISTS estado varchar(20) NOT NULL DEFAULT 'activo';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'torneos_estado_ck') THEN
    ALTER TABLE torneos ADD CONSTRAINT torneos_estado_ck CHECK (estado IN ('activo', 'finalizado'));
  END IF;
END $$;
COMMENT ON COLUMN torneos.estado IS 'activo o finalizado. Finalizado es definitivo: la aplicacion rechaza altas, bajas, pronosticos, resultados y ediciones.';

-- Listado del backoffice: participantes de un torneo, del ingreso mas reciente al mas viejo.
CREATE INDEX IF NOT EXISTS torneo_participantes_torneo_fecha_idx
  ON torneo_participantes (torneo_id, fecha_alta DESC, usuario_id);

COMMIT;
