-- Migración manual e idempotente (se puede correr más de una vez) para bases ya creadas.
-- Paginado de GET /torneos/:torneoId/solicitudes (openspec/changes/solicitudes-paginado).
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/2026-11-26-solicitudes-paginado.sql
-- No depende de otras migraciones: solo usa columnas de torneo_solicitudes que ya están en schema.sql.
--
-- El índice no usa CONCURRENTLY porque va dentro de la transacción: correrla con la API detenida.

BEGIN;

-- Filtra por torneo y estado y recorre en orden FIFO (solicitada_en, id) sin ordenar en memoria.
CREATE INDEX IF NOT EXISTS torneo_solicitudes_torneo_estado_fecha_idx
  ON torneo_solicitudes (torneo_id, estado, solicitada_en, id);

-- Queda cubierto por el prefijo (torneo_id, estado) del índice nuevo.
DROP INDEX IF EXISTS torneo_solicitudes_torneo_id_estado_idx;

COMMIT;
