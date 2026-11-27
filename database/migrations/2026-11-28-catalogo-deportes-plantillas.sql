-- Migración manual e idempotente (se puede correr más de una vez) para bases ya creadas.
-- Catálogo de deportes y plantillas de puntuación (openspec/changes/catalogo-deportes-plantillas).
-- Uso: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/2026-11-28-catalogo-deportes-plantillas.sql
--
-- Correrla con la API detenida y ANTES del deploy del back (y del front adaptado, D8): es una sola
-- transacción. Toma ACCESS EXCLUSIVE sobre plantillas_puntuacion y, por las FKs nuevas, SHARE ROW
-- EXCLUSIVE sobre deportes y usuarios (frena sus escrituras mientras dura). Con lock_timeout, si
-- la API quedó prendida aborta (sin aplicar nada) en vez de quedar esperando y frenar todo detrás.
--
-- Qué hace:
--   1. Agrega plantillas_puntuacion.deporte_id y .organizador_id (NULL = del sistema) con sus FKs.
--   2. Lo existente queda del sistema (organizador_id nace en NULL).
--   3. Asigna el deporte de las plantillas existentes según los torneos que las usan (d27). Aborta
--      si alguna no la usa ningún torneo: asignarle el deporte a mano y volver a correrla.
--   4. deporte_id NOT NULL e índices únicos parciales (aborta si hay nombres duplicados).
--   5. fn_validar_torneo: la plantilla tiene que ser activa, del deporte y del sistema o del
--      organizador del torneo.
--   6. NOTICE con los torneos legados cuya plantilla es de otro deporte (no se tocan).
--   7. Seed "por defecto" por nombre, con ids generados por la base (D8/D19): Fútbol, Pádel,
--      Básquet y Tenis, cada uno con las plantillas del sistema Clásica (3/1) y Exacta (5/1).
--      Re-correrla no reactiva bajas, no pisa nombres, descripciones ni puntos (D11/d28).

BEGIN;

SET LOCAL lock_timeout = '10s';

-- 1. Columnas y FKs -----------------------------------------------------------------------------
ALTER TABLE plantillas_puntuacion ADD COLUMN IF NOT EXISTS deporte_id uuid;
ALTER TABLE plantillas_puntuacion ADD COLUMN IF NOT EXISTS organizador_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'plantillas_puntuacion_deporte_id_fk') THEN
    ALTER TABLE plantillas_puntuacion
      ADD CONSTRAINT plantillas_puntuacion_deporte_id_fk
      FOREIGN KEY (deporte_id) REFERENCES deportes (id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'plantillas_puntuacion_organizador_id_fk') THEN
    ALTER TABLE plantillas_puntuacion
      ADD CONSTRAINT plantillas_puntuacion_organizador_id_fk
      FOREIGN KEY (organizador_id) REFERENCES usuarios (id) ON DELETE RESTRICT;
  END IF;
END $$;

COMMENT ON TABLE plantillas_puntuacion IS 'Plantillas de puntuacion de un deporte; sirven de base al crear un torneo. Del sistema (sin organizador) o personalizadas de un organizador.';
COMMENT ON COLUMN plantillas_puntuacion.organizador_id IS 'NULL = plantilla del sistema (la ve y usa cualquier organizador). Con valor = personalizada: solo la ve y usa ese organizador (y SADMIN la ve).';

-- 2. Lo existente pasa a ser del sistema: organizador_id nació en NULL, no hace falta un UPDATE.

-- 3. Deporte de lo existente (d27), solo donde falta: el deporte de los torneos que la usan; si
--    la usan torneos de varios deportes, el que tiene más torneos (empate: el menor id).
UPDATE plantillas_puntuacion p
SET deporte_id = elegido.deporte_id
FROM (
  SELECT DISTINCT ON (t.plantilla_id) t.plantilla_id, t.deporte_id
  FROM torneos t
  WHERE t.plantilla_id IS NOT NULL
  GROUP BY t.plantilla_id, t.deporte_id
  ORDER BY t.plantilla_id, count(*) DESC, t.deporte_id
) AS elegido
WHERE elegido.plantilla_id = p.id
  AND p.deporte_id IS NULL;

DO $$
DECLARE
  sin_deporte text;
BEGIN
  SELECT string_agg(format('%s (%s)', nombre, id), ', ' ORDER BY nombre, id)
  INTO sin_deporte
  FROM plantillas_puntuacion
  WHERE deporte_id IS NULL;
  IF sin_deporte IS NOT NULL THEN
    RAISE EXCEPTION 'Plantillas sin deporte (ningún torneo las usa): %. Asignales deporte_id a mano y volvé a correr la migración.', sin_deporte;
  END IF;
END $$;

-- 4. NOT NULL e índices ---------------------------------------------------------------------------
ALTER TABLE plantillas_puntuacion ALTER COLUMN deporte_id SET NOT NULL;

DO $$
DECLARE
  duplicadas text;
BEGIN
  SELECT string_agg(format('%s (deporte %s)', nombre, deporte_id), ', ' ORDER BY nombre)
  INTO duplicadas
  FROM (
    SELECT min(nombre) AS nombre, deporte_id
    FROM plantillas_puntuacion
    WHERE organizador_id IS NULL
    GROUP BY deporte_id, lower(nombre)
    HAVING count(*) > 1
  ) AS d;
  IF duplicadas IS NOT NULL THEN
    RAISE EXCEPTION 'Plantillas del sistema con el mismo nombre en un deporte: %. Renombralas a mano y volvé a correr la migración.', duplicadas;
  END IF;

  SELECT string_agg(format('%s (organizador %s, deporte %s)', nombre, organizador_id, deporte_id), ', ' ORDER BY nombre)
  INTO duplicadas
  FROM (
    SELECT min(nombre) AS nombre, organizador_id, deporte_id
    FROM plantillas_puntuacion
    WHERE organizador_id IS NOT NULL
    GROUP BY organizador_id, deporte_id, lower(nombre)
    HAVING count(*) > 1
  ) AS d;
  IF duplicadas IS NOT NULL THEN
    RAISE EXCEPTION 'Plantillas personalizadas con el mismo nombre para un organizador y deporte: %. Renombralas a mano y volvé a correr la migración.', duplicadas;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS plantillas_puntuacion_sistema_nombre_uk
  ON plantillas_puntuacion (deporte_id, lower(nombre)) WHERE organizador_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS plantillas_puntuacion_personal_nombre_uk
  ON plantillas_puntuacion (organizador_id, deporte_id, lower(nombre)) WHERE organizador_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS plantillas_puntuacion_organizador_id_idx
  ON plantillas_puntuacion (organizador_id) WHERE organizador_id IS NOT NULL;

-- 5. Trigger (mismo cuerpo que database/schema.sql) ----------------------------------------------
CREATE OR REPLACE FUNCTION fn_validar_torneo()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM fn_exigir_rol(NEW.organizador_id, 'ADMIN');

  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.deporte_id IS DISTINCT FROM OLD.deporte_id) THEN
    IF NOT EXISTS (
      SELECT 1 FROM deportes WHERE id = NEW.deporte_id AND activo
    ) THEN
      RAISE EXCEPTION 'El deporte no esta disponible';
    END IF;
  END IF;

  -- La plantilla tiene que estar activa, ser del deporte del torneo y ser del sistema o del
  -- organizador del torneo. Solo se valida al elegirla o al cambiar el deporte: un torneo legado
  -- con una plantilla de otro deporte se puede seguir editando.
  IF NEW.plantilla_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND (
           NEW.plantilla_id IS DISTINCT FROM OLD.plantilla_id
           OR NEW.deporte_id IS DISTINCT FROM OLD.deporte_id))) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM plantillas_puntuacion
      WHERE id = NEW.plantilla_id
        AND activa
        AND deporte_id = NEW.deporte_id
        AND (organizador_id IS NULL OR organizador_id = NEW.organizador_id)
    ) THEN
      RAISE EXCEPTION 'La plantilla de puntuacion no esta disponible para este torneo';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.cantidad_rondas < OLD.cantidad_rondas THEN
    IF EXISTS (
      SELECT 1
      FROM rondas
      WHERE torneo_id = NEW.id
        AND numero > NEW.cantidad_rondas
    ) THEN
      RAISE EXCEPTION 'No se puede bajar la cantidad de rondas por debajo de una ronda ya creada';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Torneos legados desparejos: no se re-validan ni se tocan ------------------------------------
DO $$
DECLARE
  desparejos integer;
BEGIN
  SELECT count(*)
  INTO desparejos
  FROM torneos t
  JOIN plantillas_puntuacion p ON p.id = t.plantilla_id
  WHERE p.deporte_id <> t.deporte_id;
  IF desparejos > 0 THEN
    RAISE NOTICE '% torneo(s) tienen una plantilla de otro deporte. Siguen andando con sus reglas copiadas; al cambiarles el deporte habrá que elegir una plantilla del deporte nuevo.', desparejos;
  END IF;
END $$;

-- 7. Seed por defecto, todo del sistema y por nombre ---------------------------------------------
-- deportes_nombre_uk es (lower(nombre)): un deporte ya cargado (aunque esté dado de baja) no se
-- duplica ni se reactiva.
INSERT INTO deportes (nombre, tipo_marcador)
VALUES ('Fútbol', 'goles'), ('Pádel', 'sets'), ('Básquet', 'puntos'), ('Tenis', 'sets')
ON CONFLICT DO NOTHING;

-- Choca con plantillas_puntuacion_sistema_nombre_uk: una del sistema con ese nombre en ese
-- deporte (aunque esté dada de baja o tenga otra descripción) se respeta tal cual.
INSERT INTO plantillas_puntuacion (deporte_id, nombre, descripcion)
SELECT d.id, v.nombre, v.descripcion
FROM deportes d
CROSS JOIN (
  VALUES
    ('Clásica', '3 puntos por resultado exacto; 1 por acertar ganador o empate.'),
    ('Exacta', '5 puntos por resultado exacto; 1 por acertar ganador o empate.')
) AS v (nombre, descripcion)
WHERE lower(d.nombre) IN ('fútbol', 'pádel', 'básquet', 'tenis')
ON CONFLICT DO NOTHING;

-- Reglas solo para las plantillas del sistema del seed que todavía no tienen ninguna: una
-- plantilla con reglas (cargadas por el seed o editadas por el administrador) no se toca.
INSERT INTO reglas_puntuacion (plantilla_id, codigo, puntos)
SELECT p.id, r.codigo, r.puntos
FROM plantillas_puntuacion p
JOIN deportes d ON d.id = p.deporte_id
JOIN (
  VALUES
    ('clásica', 'resultado_exacto', 3),
    ('clásica', 'acierto_ganador', 1),
    ('exacta', 'resultado_exacto', 5),
    ('exacta', 'acierto_ganador', 1)
) AS r (plantilla, codigo, puntos) ON r.plantilla = lower(p.nombre)
WHERE p.organizador_id IS NULL
  AND lower(d.nombre) IN ('fútbol', 'pádel', 'básquet', 'tenis')
  AND NOT EXISTS (SELECT 1 FROM reglas_puntuacion x WHERE x.plantilla_id = p.id)
ON CONFLICT (plantilla_id, codigo) DO NOTHING;

COMMIT;
