-- Migración manual e idempotente (se puede correr más de una vez) para bases ya creadas.
-- Inscripción del torneo: costo y alias de transferencia (openspec/changes/inscripcion-torneo).
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/2026-11-29-inscripcion-torneo.sql
--
-- Correrla con la API detenida, después de 2026-11-28-catalogo-deportes-plantillas.sql y ANTES
-- del deploy del back (el back nuevo selecciona las columnas). El front puede salir después: los
-- campos son nuevos y opcionales. Es una sola transacción; los ADD CONSTRAINT recorren torneos
-- bajo ACCESS EXCLUSIVE (tabla chica). Con lock_timeout, si la API quedó prendida aborta (sin
-- aplicar nada) en vez de quedar esperando y frenar todo detrás.
--
-- Qué hace:
--   1. Agrega torneos.costo_inscripcion (integer) y torneos.alias_transferencia (varchar(22)).
--      Sin backfill: los torneos existentes quedan en NULL (gratis) y cumplen los CHECK.
--   2. CHECK: costo entre 1 y 999999999; alias con formato BCRA (6 a 20 letras, dígitos, punto o
--      guion) o CBU/CVU de 22 dígitos; costo y alias juntos; solo en torneos privados.
--   3. Comentarios de las columnas.
--
-- Rollback (a mano, con la API detenida; borra los costos y alias cargados): el back anterior no
-- conoce estas columnas, y pasar a público un torneo con costo chocaría con
-- torneos_inscripcion_privado_ck (500). Revertir la base ANTES de volver al back anterior:
--   BEGIN;
--   SET LOCAL lock_timeout = '10s';
--   ALTER TABLE torneos DROP CONSTRAINT IF EXISTS torneos_inscripcion_privado_ck,
--     DROP CONSTRAINT IF EXISTS torneos_inscripcion_completa_ck,
--     DROP CONSTRAINT IF EXISTS torneos_alias_transferencia_ck,
--     DROP CONSTRAINT IF EXISTS torneos_costo_inscripcion_ck,
--     DROP COLUMN IF EXISTS alias_transferencia,
--     DROP COLUMN IF EXISTS costo_inscripcion;
--   COMMIT;

BEGIN;

SET LOCAL lock_timeout = '10s';

-- 1. Columnas ------------------------------------------------------------------------------------
ALTER TABLE torneos ADD COLUMN IF NOT EXISTS costo_inscripcion integer;
ALTER TABLE torneos ADD COLUMN IF NOT EXISTS alias_transferencia varchar(22);

-- 2. CHECK ---------------------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'torneos_costo_inscripcion_ck') THEN
    ALTER TABLE torneos ADD CONSTRAINT torneos_costo_inscripcion_ck
      CHECK (costo_inscripcion IS NULL OR costo_inscripcion BETWEEN 1 AND 999999999);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'torneos_alias_transferencia_ck') THEN
    ALTER TABLE torneos ADD CONSTRAINT torneos_alias_transferencia_ck
      CHECK (alias_transferencia IS NULL OR alias_transferencia ~ '^([A-Za-z0-9.-]{6,20}|[0-9]{22})$');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'torneos_inscripcion_completa_ck') THEN
    ALTER TABLE torneos ADD CONSTRAINT torneos_inscripcion_completa_ck
      CHECK ((costo_inscripcion IS NULL) = (alias_transferencia IS NULL));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'torneos_inscripcion_privado_ck') THEN
    ALTER TABLE torneos ADD CONSTRAINT torneos_inscripcion_privado_ck
      CHECK (visibilidad = 'privado' OR costo_inscripcion IS NULL);
  END IF;
END $$;

-- 3. Comentarios ---------------------------------------------------------------------------------
COMMENT ON COLUMN torneos.costo_inscripcion IS 'Costo de inscripcion en pesos enteros. NULL = gratis; solo torneos privados; informativo, sin seguimiento de pagos.';
COMMENT ON COLUMN torneos.alias_transferencia IS 'Alias BCRA o CBU/CVU para transferir la inscripcion. NULL = gratis; solo torneos privados; informativo, sin seguimiento de pagos.';

COMMIT;
