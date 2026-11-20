-- Migracion para bases existentes (schema.sql ya incluye estos cambios).
-- Agrega la descripcion del torneo y los indices del listado GET /torneos.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE torneos ADD COLUMN IF NOT EXISTS descripcion varchar(500);

CREATE INDEX IF NOT EXISTS torneos_nombre_trgm_idx ON torneos USING gin (nombre gin_trgm_ops);
CREATE INDEX IF NOT EXISTS torneos_descripcion_trgm_idx ON torneos USING gin (descripcion gin_trgm_ops);
CREATE INDEX IF NOT EXISTS torneos_created_at_idx ON torneos (created_at DESC, id DESC);

COMMIT;
