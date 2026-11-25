-- Migración manual e idempotente (se puede correr más de una vez) para bases ya creadas.
-- Buscador general de usuarios GET /usuarios (openspec/changes/buscador-usuarios).
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/2026-11-27-buscador-usuarios.sql
-- No depende de otras migraciones: solo usa la tabla usuarios y la extensión pg_trgm.
--
-- Los índices no usan CONCURRENTLY porque van dentro de la transacción: correrla con la API detenida.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ILIKE '%texto%' y 'texto%' (3 caracteres o más) sobre email, nombre, apellido y "nombre apellido".
-- La expresión de nombre completo tiene que ser idéntica a la de pg-user-search.repository.ts.
CREATE INDEX IF NOT EXISTS usuarios_email_trgm_idx ON usuarios USING gin (email gin_trgm_ops);
CREATE INDEX IF NOT EXISTS usuarios_nombre_trgm_idx ON usuarios USING gin (nombre gin_trgm_ops);
CREATE INDEX IF NOT EXISTS usuarios_apellido_trgm_idx ON usuarios USING gin (apellido gin_trgm_ops);
CREATE INDEX IF NOT EXISTS usuarios_nombre_completo_trgm_idx
  ON usuarios USING gin ((nombre || ' ' || COALESCE(apellido, '')) gin_trgm_ops);

COMMIT;
