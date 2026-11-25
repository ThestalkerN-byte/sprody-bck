-- Migración manual e idempotente (se puede correr más de una vez) para bases ya creadas.
-- Participantes confirmados, bajas y cierre del torneo (openspec/changes/participantes-torneo).
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/2026-11-25-participantes.sql
-- Requiere haber corrido antes 2026-11-25-pronosticos.sql.
--
-- Agregar una columna con DEFAULT constante no reescribe la tabla (PostgreSQL 11+), así que el
-- lock sobre torneos dura poco. El indice no usa CONCURRENTLY porque va dentro de la transaccion:
-- correrla con la API detenida.

BEGIN;

ALTER TABLE torneos ADD COLUMN IF NOT EXISTS estado varchar(20) NOT NULL DEFAULT 'activo';
-- El CHECK se agrega NOT VALID (no recorre la tabla bajo ACCESS EXCLUSIVE) y se valida despues
-- con VALIDATE CONSTRAINT, que solo toma SHARE UPDATE EXCLUSIVE y no bloquea lecturas ni escrituras.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'torneos_estado_ck') THEN
    ALTER TABLE torneos ADD CONSTRAINT torneos_estado_ck CHECK (estado IN ('activo', 'finalizado')) NOT VALID;
  END IF;
END $$;
ALTER TABLE torneos VALIDATE CONSTRAINT torneos_estado_ck;
COMMENT ON COLUMN torneos.estado IS 'activo o finalizado. Finalizado es definitivo: la aplicacion rechaza altas, bajas, pronosticos, resultados y ediciones.';

-- Listado del backoffice: participantes de un torneo, del ingreso mas reciente al mas viejo.
CREATE INDEX IF NOT EXISTS torneo_participantes_torneo_fecha_idx
  ON torneo_participantes (torneo_id, fecha_alta DESC, usuario_id);

-- Expulsiones: la baja hecha por el organizador o un superadmin impide volver a unirse.
CREATE TABLE IF NOT EXISTS torneo_expulsiones (
  torneo_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  expulsado_por uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT torneo_expulsiones_pk PRIMARY KEY (torneo_id, usuario_id),
  CONSTRAINT torneo_expulsiones_torneo_id_fk FOREIGN KEY (torneo_id) REFERENCES torneos (id) ON DELETE CASCADE,
  CONSTRAINT torneo_expulsiones_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT torneo_expulsiones_expulsado_por_fk FOREIGN KEY (expulsado_por) REFERENCES usuarios (id) ON DELETE RESTRICT
);
COMMENT ON TABLE torneo_expulsiones IS 'Bajas hechas por el organizador o un superadmin. Quien figura aca no puede volver a unirse al torneo (ni por alta directa ni por solicitud). Abandonar por cuenta propia no deja fila.';

-- Torneos ya finalizados antes de esta migracion: sus solicitudes pendientes no podrian
-- resolverse nunca. Se rechazan (resueltas por el organizador). Idempotente.
UPDATE torneo_solicitudes s
SET estado = 'rechazada', resuelta_en = now(), resuelta_por = t.organizador_id
FROM torneos t
WHERE t.id = s.torneo_id AND t.estado = 'finalizado' AND s.estado = 'pendiente';

COMMIT;
