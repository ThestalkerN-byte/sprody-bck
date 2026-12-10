-- Sprody — esquema PostgreSQL
--
-- En pgAdmin: crear la base "sprody", abrir Query Tool sobre esa base
-- y ejecutar este archivo completo (F5).
--
-- Vuelve a crear el esquema desde cero. Si ya hay datos en estas tablas, los borra.
-- Requiere PostgreSQL 13 o superior.
-- gen_random_uuid() genera UUID version 4 para todas las claves primarias.
--
-- Los NOTICE de "does not exist, skipping" en la primera corrida son normales:
-- el script intenta borrar tablas que todavia no existen.

-- En PostgreSQL 15+ el esquema public no queda elegido para crear objetos.
CREATE SCHEMA IF NOT EXISTS public;
GRANT USAGE, CREATE ON SCHEMA public TO CURRENT_USER;
SET search_path TO public;

-- pg_trgm: indices GIN para busquedas ILIKE '%texto%' (listado de torneos).
CREATE EXTENSION IF NOT EXISTS pg_trgm;

BEGIN;

DROP TABLE IF EXISTS posiciones CASCADE;
DROP TABLE IF EXISTS pronosticos CASCADE;
DROP TABLE IF EXISTS partidos CASCADE;
DROP TABLE IF EXISTS rondas CASCADE;
DROP TABLE IF EXISTS torneo_solicitudes CASCADE;
DROP TABLE IF EXISTS torneo_favoritos CASCADE;
DROP TABLE IF EXISTS torneo_expulsiones CASCADE;
DROP TABLE IF EXISTS torneo_participantes CASCADE;
DROP TABLE IF EXISTS torneo_supervisores CASCADE;
DROP TABLE IF EXISTS torneo_equipos CASCADE;
DROP TABLE IF EXISTS equipos CASCADE;
DROP TABLE IF EXISTS torneo_reglas_puntuacion CASCADE;
DROP TABLE IF EXISTS torneos CASCADE;
DROP TABLE IF EXISTS reglas_puntuacion CASCADE;
DROP TABLE IF EXISTS plantillas_puntuacion CASCADE;
DROP TABLE IF EXISTS deportes CASCADE;
DROP TABLE IF EXISTS recuperaciones_password CASCADE;
DROP TABLE IF EXISTS sesiones CASCADE;
DROP TABLE IF EXISTS usuario_roles CASCADE;
DROP TABLE IF EXISTS usuarios CASCADE;
DROP TABLE IF EXISTS roles CASCADE;

DROP FUNCTION IF EXISTS fn_set_updated_at();
DROP FUNCTION IF EXISTS fn_exigir_rol(uuid, text);
DROP FUNCTION IF EXISTS fn_validar_torneo();
DROP FUNCTION IF EXISTS fn_validar_ronda();
DROP FUNCTION IF EXISTS fn_validar_torneo_equipo();
DROP FUNCTION IF EXISTS fn_validar_nombre_equipo();
DROP FUNCTION IF EXISTS fn_validar_partido();
DROP FUNCTION IF EXISTS fn_validar_supervisor();
DROP FUNCTION IF EXISTS fn_validar_solicitud();
DROP FUNCTION IF EXISTS fn_validar_pronostico();
DROP FUNCTION IF EXISTS fn_validar_posicion();
DROP FUNCTION IF EXISTS fn_borrar_posicion_al_salir();

-- ---------------------------------------------------------------------------
-- Identidad
-- ---------------------------------------------------------------------------

CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre varchar(30) NOT NULL,
  CONSTRAINT roles_nombre_uk UNIQUE (nombre),
  CONSTRAINT roles_nombre_ck CHECK (
    nombre IN ('SADMIN', 'ADMIN', 'SUPERVISOR', 'JUGADOR', 'INVITADO')
  )
);

COMMENT ON TABLE roles IS 'Roles disponibles en la aplicacion.';

CREATE TABLE usuarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(255) NOT NULL,
  password_hash text NOT NULL,
  nombre varchar(120) NOT NULL,
  apellido varchar(120),
  fecha_nacimiento date,
  pais_id integer,
  provincia_id integer,
  ciudad_id integer,
  activo boolean NOT NULL DEFAULT true,
  debe_cambiar_password boolean NOT NULL DEFAULT false,
  password_actualizado_en timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT usuarios_nombre_ck CHECK (char_length(btrim(nombre)) > 0),
  CONSTRAINT usuarios_apellido_ck CHECK (
    apellido IS NULL OR char_length(btrim(apellido)) > 0
  ),
  CONSTRAINT usuarios_fecha_nacimiento_ck CHECK (
    fecha_nacimiento IS NULL OR fecha_nacimiento < CURRENT_DATE
  )
);

COMMENT ON TABLE usuarios IS 'Cuentas de acceso. La clave provisoria del organizador la carga el superadmin y debe_cambiar_password obliga a cambiarla en el primer inicio de sesion. Apellido, nacimiento y ubicacion los exige el registro publico.';
COMMENT ON COLUMN usuarios.password_hash IS 'Hash Argon2id de la contrasena. Nunca se guarda en texto plano.';
COMMENT ON COLUMN usuarios.debe_cambiar_password IS 'True mientras la clave la haya definido el superadmin y el organizador no la haya cambiado.';
COMMENT ON COLUMN usuarios.pais_id IS 'Id de pais de Countries States Cities Database. No hay tabla local de paises.';
COMMENT ON COLUMN usuarios.provincia_id IS 'Id de provincia de Countries States Cities Database.';
COMMENT ON COLUMN usuarios.ciudad_id IS 'Id de ciudad de Countries States Cities Database.';

CREATE UNIQUE INDEX usuarios_email_uk ON usuarios (lower(email));
-- Buscador de usuarios (GET /usuarios): ILIKE sobre email, nombre, apellido y "nombre apellido".
CREATE INDEX usuarios_email_trgm_idx ON usuarios USING gin (email gin_trgm_ops);
CREATE INDEX usuarios_nombre_trgm_idx ON usuarios USING gin (nombre gin_trgm_ops);
CREATE INDEX usuarios_apellido_trgm_idx ON usuarios USING gin (apellido gin_trgm_ops);
CREATE INDEX usuarios_nombre_completo_trgm_idx
  ON usuarios USING gin ((nombre || ' ' || COALESCE(apellido, '')) gin_trgm_ops);

CREATE TABLE usuario_roles (
  usuario_id uuid NOT NULL,
  rol_id uuid NOT NULL,
  asignado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT usuario_roles_pk PRIMARY KEY (usuario_id, rol_id),
  CONSTRAINT usuario_roles_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT usuario_roles_rol_id_fk FOREIGN KEY (rol_id) REFERENCES roles (id) ON DELETE RESTRICT
);

COMMENT ON TABLE usuario_roles IS 'Tabla intermedia entre usuarios y roles. Un usuario puede tener mas de un rol.';

CREATE INDEX usuario_roles_rol_id_idx ON usuario_roles (rol_id);

CREATE TABLE sesiones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL,
  refresh_token_hash text NOT NULL,
  expira_en timestamptz NOT NULL,
  revocada_en timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sesiones_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT sesiones_refresh_token_hash_uk UNIQUE (refresh_token_hash)
);

COMMENT ON TABLE sesiones IS 'Sesiones de refresh. El token en claro viaja en cookie; aca se guarda su SHA-256. Logout y rotacion ponen revocada_en.';

CREATE INDEX sesiones_usuario_id_idx ON sesiones (usuario_id);

CREATE TABLE recuperaciones_password (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL,
  token_hash text NOT NULL,
  expira_en timestamptz NOT NULL,
  usado_en timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT recuperaciones_password_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT recuperaciones_password_token_hash_uk UNIQUE (token_hash)
);

COMMENT ON TABLE recuperaciones_password IS 'Tokens de un solo uso para restablecer la contrasena. Se guarda el hash, no el token.';

CREATE INDEX recuperaciones_password_usuario_id_idx ON recuperaciones_password (usuario_id);

-- ---------------------------------------------------------------------------
-- Catalogos
-- ---------------------------------------------------------------------------

CREATE TABLE deportes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre varchar(80) NOT NULL,
  tipo_marcador varchar(20) NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT deportes_tipo_marcador_ck CHECK (tipo_marcador IN ('goles', 'puntos', 'sets')),
  CONSTRAINT deportes_nombre_ck CHECK (char_length(btrim(nombre)) > 0)
);

COMMENT ON TABLE deportes IS 'Catalogo de deportes con ABM del organizador. La baja es logica (activo = false).';
COMMENT ON COLUMN deportes.tipo_marcador IS 'Define como se carga el resultado: goles, puntos o sets.';

CREATE UNIQUE INDEX deportes_nombre_uk ON deportes (lower(nombre));

CREATE TABLE plantillas_puntuacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deporte_id uuid NOT NULL,
  organizador_id uuid,
  nombre varchar(120) NOT NULL,
  descripcion text,
  activa boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plantillas_puntuacion_deporte_id_fk FOREIGN KEY (deporte_id) REFERENCES deportes (id) ON DELETE RESTRICT,
  CONSTRAINT plantillas_puntuacion_organizador_id_fk FOREIGN KEY (organizador_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
  CONSTRAINT plantillas_puntuacion_nombre_ck CHECK (char_length(btrim(nombre)) > 0)
);

COMMENT ON TABLE plantillas_puntuacion IS 'Plantillas de puntuacion de un deporte; sirven de base al crear un torneo. Del sistema (sin organizador) o personalizadas de un organizador.';
COMMENT ON COLUMN plantillas_puntuacion.organizador_id IS 'NULL = plantilla del sistema (la ve y usa cualquier organizador). Con valor = personalizada: solo la ve y usa ese organizador (y SADMIN la ve).';

-- El nombre es unico entre las del sistema de un deporte y, por separado, entre las de cada
-- organizador y deporte: un organizador puede tener su "Clasica" sin chocar con la del sistema.
CREATE UNIQUE INDEX plantillas_puntuacion_sistema_nombre_uk
  ON plantillas_puntuacion (deporte_id, lower(nombre)) WHERE organizador_id IS NULL;
CREATE UNIQUE INDEX plantillas_puntuacion_personal_nombre_uk
  ON plantillas_puntuacion (organizador_id, deporte_id, lower(nombre)) WHERE organizador_id IS NOT NULL;
CREATE INDEX plantillas_puntuacion_organizador_id_idx
  ON plantillas_puntuacion (organizador_id) WHERE organizador_id IS NOT NULL;

CREATE TABLE reglas_puntuacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plantilla_id uuid NOT NULL,
  codigo varchar(40) NOT NULL,
  puntos integer NOT NULL,
  CONSTRAINT reglas_puntuacion_pk_codigo_uk UNIQUE (plantilla_id, codigo),
  CONSTRAINT reglas_puntuacion_plantilla_id_fk FOREIGN KEY (plantilla_id) REFERENCES plantillas_puntuacion (id) ON DELETE CASCADE,
  CONSTRAINT reglas_puntuacion_codigo_ck CHECK (codigo IN ('resultado_exacto', 'acierto_ganador')),
  CONSTRAINT reglas_puntuacion_puntos_ck CHECK (puntos >= 0)
);

COMMENT ON TABLE reglas_puntuacion IS 'Puntos de cada acierto dentro de una plantilla.';

-- ---------------------------------------------------------------------------
-- Torneo
-- ---------------------------------------------------------------------------

CREATE TABLE torneos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizador_id uuid NOT NULL,
  deporte_id uuid NOT NULL,
  plantilla_id uuid,
  nombre varchar(150) NOT NULL,
  cantidad_rondas integer NOT NULL,
  formato varchar(20) NOT NULL,
  visibilidad varchar(20) NOT NULL,
  ciudad varchar(120),
  complejo varchar(150),
  fecha_limite_pronosticos timestamptz,
  criterio_desempate varchar(40) NOT NULL DEFAULT 'puntos_aciertos_fecha',
  puestos_con_premio integer NOT NULL DEFAULT 0,
  token_invitacion varchar(128),
  descripcion varchar(500),
  estado varchar(20) NOT NULL DEFAULT 'activo',
  costo_inscripcion integer,
  alias_transferencia varchar(22),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT torneos_organizador_id_fk FOREIGN KEY (organizador_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
  CONSTRAINT torneos_deporte_id_fk FOREIGN KEY (deporte_id) REFERENCES deportes (id) ON DELETE RESTRICT,
  CONSTRAINT torneos_plantilla_id_fk FOREIGN KEY (plantilla_id) REFERENCES plantillas_puntuacion (id) ON DELETE SET NULL,
  CONSTRAINT torneos_nombre_ck CHECK (char_length(btrim(nombre)) > 0),
  CONSTRAINT torneos_cantidad_rondas_ck CHECK (cantidad_rondas >= 1),
  CONSTRAINT torneos_formato_ck CHECK (formato IN ('liga', 'eliminacion', 'grupos')),
  CONSTRAINT torneos_visibilidad_ck CHECK (visibilidad IN ('publico', 'privado')),
  CONSTRAINT torneos_criterio_desempate_ck CHECK (criterio_desempate IN ('puntos_aciertos_fecha')),
  CONSTRAINT torneos_puestos_con_premio_ck CHECK (puestos_con_premio >= 0),
  CONSTRAINT torneos_token_invitacion_uk UNIQUE (token_invitacion),
  CONSTRAINT torneos_token_visibilidad_ck CHECK (visibilidad <> 'publico' OR token_invitacion IS NULL),
  CONSTRAINT torneos_estado_ck CHECK (estado IN ('activo', 'finalizado')),
  CONSTRAINT torneos_costo_inscripcion_ck CHECK (costo_inscripcion IS NULL OR costo_inscripcion BETWEEN 1 AND 999999999),
  CONSTRAINT torneos_alias_transferencia_ck CHECK (alias_transferencia IS NULL OR alias_transferencia ~ '^([A-Za-z0-9.-]{6,20}|[0-9]{22})$'),
  CONSTRAINT torneos_inscripcion_completa_ck CHECK ((costo_inscripcion IS NULL) = (alias_transferencia IS NULL)),
  CONSTRAINT torneos_inscripcion_privado_ck CHECK (visibilidad = 'privado' OR costo_inscripcion IS NULL)
);

COMMENT ON TABLE torneos IS 'Torneo creado por un organizador. cantidad_rondas fija cuantas rondas se generan al darlo de alta.';
COMMENT ON COLUMN torneos.fecha_limite_pronosticos IS 'Si queda vacia, la aplicacion usa la fecha limite por defecto.';
COMMENT ON COLUMN torneos.criterio_desempate IS 'puntos_aciertos_fecha: mas puntos, despues mas aciertos exactos, despues el pronostico cargado antes.';
COMMENT ON COLUMN torneos.token_invitacion IS 'Link de invitacion de un torneo privado. En un torneo publico queda vacio.';
COMMENT ON COLUMN torneos.costo_inscripcion IS 'Costo de inscripcion en pesos enteros. NULL = gratis; solo torneos privados; informativo, sin seguimiento de pagos.';
COMMENT ON COLUMN torneos.alias_transferencia IS 'Alias BCRA o CBU/CVU para transferir la inscripcion. NULL = gratis; solo torneos privados; informativo, sin seguimiento de pagos.';

CREATE INDEX torneos_organizador_id_idx ON torneos (organizador_id);
CREATE INDEX torneos_deporte_id_idx ON torneos (deporte_id);
CREATE INDEX torneos_plantilla_id_idx ON torneos (plantilla_id);
CREATE INDEX torneos_visibilidad_idx ON torneos (visibilidad);
COMMENT ON COLUMN torneos.estado IS 'activo o finalizado. Finalizado es definitivo: la aplicacion rechaza altas, bajas, pronosticos, resultados y ediciones.';
CREATE INDEX torneos_ciudad_idx ON torneos (ciudad);
CREATE INDEX torneos_nombre_lower_idx ON torneos (lower(nombre));
CREATE INDEX torneos_nombre_trgm_idx ON torneos USING gin (nombre gin_trgm_ops);
CREATE INDEX torneos_descripcion_trgm_idx ON torneos USING gin (descripcion gin_trgm_ops);
CREATE INDEX torneos_created_at_idx ON torneos (created_at DESC, id DESC);

CREATE TABLE torneo_reglas_puntuacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  torneo_id uuid NOT NULL,
  codigo varchar(40) NOT NULL,
  puntos integer NOT NULL,
  CONSTRAINT torneo_reglas_puntuacion_codigo_uk UNIQUE (torneo_id, codigo),
  CONSTRAINT torneo_reglas_puntuacion_torneo_id_fk FOREIGN KEY (torneo_id) REFERENCES torneos (id) ON DELETE CASCADE,
  CONSTRAINT torneo_reglas_puntuacion_codigo_ck CHECK (codigo IN ('resultado_exacto', 'acierto_ganador')),
  CONSTRAINT torneo_reglas_puntuacion_puntos_ck CHECK (puntos >= 0)
);

COMMENT ON TABLE torneo_reglas_puntuacion IS 'Copia de las reglas de la plantilla al crear el torneo. Editar la plantilla no cambia torneos ya creados.';

CREATE TABLE equipos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre varchar(120) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT equipos_nombre_ck CHECK (char_length(btrim(nombre)) > 0)
);

COMMENT ON TABLE equipos IS 'Equipo identificado solo por su nombre.';

CREATE TABLE torneo_equipos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  torneo_id uuid NOT NULL,
  equipo_id uuid NOT NULL,
  usuario_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT torneo_equipos_torneo_equipo_uk UNIQUE (torneo_id, equipo_id),
  CONSTRAINT torneo_equipos_torneo_id_fk FOREIGN KEY (torneo_id) REFERENCES torneos (id) ON DELETE CASCADE,
  CONSTRAINT torneo_equipos_equipo_id_fk FOREIGN KEY (equipo_id) REFERENCES equipos (id) ON DELETE RESTRICT,
  CONSTRAINT torneo_equipos_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL
);

COMMENT ON TABLE torneo_equipos IS 'Participacion de un equipo en un torneo. usuario_id queda vacio hasta asociar una persona al equipo.';
COMMENT ON COLUMN torneo_equipos.usuario_id IS 'Reserva para asociar un usuario al equipo del torneo. Hoy no se usa.';

CREATE INDEX torneo_equipos_equipo_id_idx ON torneo_equipos (equipo_id);
CREATE INDEX torneo_equipos_usuario_id_idx ON torneo_equipos (usuario_id);

CREATE TABLE torneo_supervisores (
  torneo_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  asignado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT torneo_supervisores_pk PRIMARY KEY (torneo_id, usuario_id),
  CONSTRAINT torneo_supervisores_usuario_id_uk UNIQUE (usuario_id),
  CONSTRAINT torneo_supervisores_torneo_id_fk FOREIGN KEY (torneo_id) REFERENCES torneos (id) ON DELETE CASCADE,
  CONSTRAINT torneo_supervisores_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
);

COMMENT ON TABLE torneo_supervisores IS 'Asignacion de un supervisor a un torneo. Cada supervisor pertenece a un solo torneo.';

CREATE TABLE torneo_participantes (
  torneo_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  fecha_alta timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT torneo_participantes_pk PRIMARY KEY (torneo_id, usuario_id),
  CONSTRAINT torneo_participantes_torneo_id_fk FOREIGN KEY (torneo_id) REFERENCES torneos (id) ON DELETE CASCADE,
  CONSTRAINT torneo_participantes_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE RESTRICT
);

COMMENT ON TABLE torneo_participantes IS 'Usuarios que juegan un torneo, por alta directa o por link de invitacion.';

CREATE INDEX torneo_participantes_usuario_id_idx ON torneo_participantes (usuario_id);
-- Listado del backoffice: participantes de un torneo, del ingreso mas reciente al mas viejo.
CREATE INDEX torneo_participantes_torneo_fecha_idx ON torneo_participantes (torneo_id, fecha_alta DESC, usuario_id);

CREATE TABLE torneo_expulsiones (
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

CREATE TABLE torneo_favoritos (
  torneo_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  marcado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT torneo_favoritos_pk PRIMARY KEY (torneo_id, usuario_id),
  CONSTRAINT torneo_favoritos_torneo_id_fk FOREIGN KEY (torneo_id) REFERENCES torneos (id) ON DELETE CASCADE,
  CONSTRAINT torneo_favoritos_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
);

COMMENT ON TABLE torneo_favoritos IS 'Torneos marcados para mostrarlos primero en el listado del usuario.';

CREATE INDEX torneo_favoritos_usuario_id_idx ON torneo_favoritos (usuario_id);

CREATE TABLE torneo_solicitudes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  torneo_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  estado varchar(20) NOT NULL DEFAULT 'pendiente',
  solicitada_en timestamptz NOT NULL DEFAULT now(),
  resuelta_en timestamptz,
  resuelta_por uuid,
  CONSTRAINT torneo_solicitudes_torneo_id_fk FOREIGN KEY (torneo_id) REFERENCES torneos (id) ON DELETE CASCADE,
  CONSTRAINT torneo_solicitudes_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT torneo_solicitudes_resuelta_por_fk FOREIGN KEY (resuelta_por) REFERENCES usuarios (id) ON DELETE RESTRICT,
  CONSTRAINT torneo_solicitudes_estado_ck CHECK (estado IN ('pendiente', 'aceptada', 'rechazada')),
  CONSTRAINT torneo_solicitudes_resolucion_ck CHECK (
    (estado = 'pendiente' AND resuelta_en IS NULL AND resuelta_por IS NULL)
    OR (estado IN ('aceptada', 'rechazada') AND resuelta_en IS NOT NULL AND resuelta_por IS NOT NULL)
  )
);

COMMENT ON TABLE torneo_solicitudes IS 'Pedidos de ingreso de un jugador a un torneo privado. Al aceptarse, la aplicacion crea la fila en torneo_participantes dentro de la misma transaccion.';
COMMENT ON COLUMN torneo_solicitudes.estado IS 'pendiente, aceptada o rechazada. Una solicitud resuelta no vuelve a cambiar.';
COMMENT ON COLUMN torneo_solicitudes.resuelta_en IS 'Momento de la resolucion. Queda vacio mientras la solicitud esta pendiente.';
COMMENT ON COLUMN torneo_solicitudes.resuelta_por IS 'Organizador, supervisor del torneo o superadmin que resolvio la solicitud. Queda vacio mientras esta pendiente.';

CREATE UNIQUE INDEX torneo_solicitudes_pendiente_uk ON torneo_solicitudes (torneo_id, usuario_id) WHERE estado = 'pendiente';
-- Listado paginado del backoffice: filtra por torneo y estado y recorre en orden FIFO (solicitada_en, id).
CREATE INDEX torneo_solicitudes_torneo_estado_fecha_idx ON torneo_solicitudes (torneo_id, estado, solicitada_en, id);
CREATE INDEX torneo_solicitudes_usuario_id_idx ON torneo_solicitudes (usuario_id);
CREATE INDEX torneo_solicitudes_resuelta_por_idx ON torneo_solicitudes (resuelta_por);

-- ---------------------------------------------------------------------------
-- Competencia
-- ---------------------------------------------------------------------------

CREATE TABLE rondas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  torneo_id uuid NOT NULL,
  numero integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rondas_torneo_numero_uk UNIQUE (torneo_id, numero),
  CONSTRAINT rondas_torneo_id_fk FOREIGN KEY (torneo_id) REFERENCES torneos (id) ON DELETE CASCADE,
  CONSTRAINT rondas_numero_ck CHECK (numero >= 1)
);

COMMENT ON TABLE rondas IS 'Rondas generadas al crear el torneo, de 1 a cantidad_rondas. Los partidos se cargan despues, dentro de cada ronda.';

CREATE TABLE partidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ronda_id uuid NOT NULL,
  torneo_equipo_local_id uuid NOT NULL,
  torneo_equipo_visitante_id uuid NOT NULL,
  fecha timestamptz,
  marcador_local integer,
  marcador_visitante integer,
  estado varchar(20) NOT NULL DEFAULT 'pendiente',
  resultado_cargado_por uuid,
  resultado_cargado_en timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partidos_ronda_id_fk FOREIGN KEY (ronda_id) REFERENCES rondas (id) ON DELETE CASCADE,
  CONSTRAINT partidos_resultado_cargado_por_fk FOREIGN KEY (resultado_cargado_por) REFERENCES usuarios (id) ON DELETE SET NULL,
  CONSTRAINT partidos_local_id_fk FOREIGN KEY (torneo_equipo_local_id) REFERENCES torneo_equipos (id) ON DELETE RESTRICT,
  CONSTRAINT partidos_visitante_id_fk FOREIGN KEY (torneo_equipo_visitante_id) REFERENCES torneo_equipos (id) ON DELETE RESTRICT,
  CONSTRAINT partidos_equipos_distintos_ck CHECK (torneo_equipo_local_id <> torneo_equipo_visitante_id),
  CONSTRAINT partidos_estado_ck CHECK (estado IN ('pendiente', 'jugado')),
  CONSTRAINT partidos_marcador_ck CHECK (
    (
      estado = 'pendiente'
      AND marcador_local IS NULL
      AND marcador_visitante IS NULL
    )
    OR (
      estado = 'jugado'
      AND marcador_local IS NOT NULL
      AND marcador_visitante IS NOT NULL
      AND marcador_local >= 0
      AND marcador_visitante >= 0
    )
  )
);

COMMENT ON TABLE partidos IS 'Partido de una ronda entre dos equipos del mismo torneo.';
COMMENT ON COLUMN partidos.resultado_cargado_por IS 'Auditoria: quien cargo o corrigio el resultado por ultima vez.';
COMMENT ON COLUMN partidos.resultado_cargado_en IS 'Auditoria: cuando se cargo o corrigio el resultado por ultima vez.';

CREATE INDEX partidos_ronda_id_idx ON partidos (ronda_id);
CREATE INDEX partidos_local_id_idx ON partidos (torneo_equipo_local_id);
CREATE INDEX partidos_visitante_id_idx ON partidos (torneo_equipo_visitante_id);
CREATE INDEX partidos_resultado_cargado_por_idx ON partidos (resultado_cargado_por);

CREATE TABLE pronosticos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partido_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  cargado_por_usuario_id uuid NOT NULL,
  marcador_local integer NOT NULL,
  marcador_visitante integer NOT NULL,
  puntos_obtenidos integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pronosticos_partido_usuario_uk UNIQUE (partido_id, usuario_id),
  CONSTRAINT pronosticos_partido_id_fk FOREIGN KEY (partido_id) REFERENCES partidos (id) ON DELETE CASCADE,
  CONSTRAINT pronosticos_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
  CONSTRAINT pronosticos_cargado_por_fk FOREIGN KEY (cargado_por_usuario_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
  CONSTRAINT pronosticos_marcador_ck CHECK (marcador_local >= 0 AND marcador_visitante >= 0),
  CONSTRAINT pronosticos_puntos_ck CHECK (puntos_obtenidos IS NULL OR puntos_obtenidos >= 0)
);

COMMENT ON TABLE pronosticos IS 'Pronostico de un jugador para un partido. created_at desempata cuando hay igualdad de puntos y aciertos.';
COMMENT ON COLUMN pronosticos.usuario_id IS 'Jugador al que corresponde el pronostico.';
COMMENT ON COLUMN pronosticos.cargado_por_usuario_id IS 'Quien lo cargo: el propio jugador o el supervisor del torneo.';
COMMENT ON COLUMN pronosticos.puntos_obtenidos IS 'Se completa cuando el partido pasa a jugado.';

CREATE INDEX pronosticos_usuario_id_idx ON pronosticos (usuario_id);
CREATE INDEX pronosticos_cargado_por_idx ON pronosticos (cargado_por_usuario_id);

CREATE TABLE posiciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  torneo_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  puntos integer NOT NULL DEFAULT 0,
  aciertos integer NOT NULL DEFAULT 0,
  aciertos_ganador integer NOT NULL DEFAULT 0,
  pronosticos_evaluados integer NOT NULL DEFAULT 0,
  primer_pronostico timestamptz,
  puesto integer,
  recibe_premio boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT posiciones_torneo_usuario_uk UNIQUE (torneo_id, usuario_id),
  CONSTRAINT posiciones_torneo_id_fk FOREIGN KEY (torneo_id) REFERENCES torneos (id) ON DELETE CASCADE,
  CONSTRAINT posiciones_usuario_id_fk FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE RESTRICT,
  CONSTRAINT posiciones_puntos_ck CHECK (puntos >= 0),
  CONSTRAINT posiciones_aciertos_ck CHECK (aciertos >= 0),
  CONSTRAINT posiciones_aciertos_ganador_ck CHECK (aciertos_ganador >= 0),
  CONSTRAINT posiciones_pronosticos_evaluados_ck CHECK (pronosticos_evaluados >= 0),
  CONSTRAINT posiciones_puesto_ck CHECK (puesto IS NULL OR puesto >= 1)
);

COMMENT ON TABLE posiciones IS 'Tabla de posiciones del torneo: una fila por participante. Los totales se recalculan al cargar el resultado de un partido; el puesto tambien al sumarse un participante y al cargar su primer pronostico.';
COMMENT ON COLUMN posiciones.aciertos IS 'Aciertos de resultado exacto. Segundo criterio de desempate.';
COMMENT ON COLUMN posiciones.aciertos_ganador IS 'Pronosticos que acertaron ganador o empate (incluye los exactos).';
COMMENT ON COLUMN posiciones.pronosticos_evaluados IS 'Pronosticos de partidos ya jugados.';
COMMENT ON COLUMN posiciones.primer_pronostico IS 'Primer pronostico cargado en el torneo. Tercer criterio de desempate.';
COMMENT ON COLUMN posiciones.recibe_premio IS 'True si el puesto esta dentro de puestos_con_premio del torneo.';

CREATE INDEX posiciones_usuario_id_idx ON posiciones (usuario_id);
CREATE INDEX posiciones_torneo_puesto_idx ON posiciones (torneo_id, puesto);

-- ---------------------------------------------------------------------------
-- Reglas que cruzan tablas
-- ---------------------------------------------------------------------------

CREATE FUNCTION fn_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE FUNCTION fn_exigir_rol(p_usuario_id uuid, p_rol text)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM usuario_roles ur
    JOIN roles r ON r.id = ur.rol_id
    WHERE ur.usuario_id = p_usuario_id
      AND r.nombre IN (p_rol, 'SADMIN')
  ) THEN
    RAISE EXCEPTION 'El usuario % no tiene el rol %', p_usuario_id, p_rol;
  END IF;
END;
$$;

CREATE FUNCTION fn_validar_torneo()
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

CREATE FUNCTION fn_validar_ronda()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  max_rondas integer;
BEGIN
  SELECT cantidad_rondas
  INTO max_rondas
  FROM torneos
  WHERE id = NEW.torneo_id;

  IF NEW.numero > max_rondas THEN
    RAISE EXCEPTION 'La ronda % supera la cantidad de rondas del torneo (%)', NEW.numero, max_rondas;
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION fn_validar_torneo_equipo()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM torneo_equipos te
    JOIN equipos existente ON existente.id = te.equipo_id
    JOIN equipos nuevo ON nuevo.id = NEW.equipo_id
    WHERE te.torneo_id = NEW.torneo_id
      AND te.id <> NEW.id
      AND lower(existente.nombre) = lower(nuevo.nombre)
  ) THEN
    RAISE EXCEPTION 'Ese nombre de equipo ya esta en el torneo';
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION fn_validar_nombre_equipo()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM torneo_equipos te
    JOIN torneo_equipos otro
      ON otro.torneo_id = te.torneo_id
     AND otro.id <> te.id
    JOIN equipos otro_equipo ON otro_equipo.id = otro.equipo_id
    WHERE te.equipo_id = NEW.id
      AND lower(otro_equipo.nombre) = lower(NEW.nombre)
  ) THEN
    RAISE EXCEPTION 'Ese nombre de equipo ya esta en el torneo';
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION fn_validar_partido()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  torneo_de_ronda uuid;
  torneo_local uuid;
  torneo_visitante uuid;
BEGIN
  SELECT torneo_id INTO torneo_de_ronda FROM rondas WHERE id = NEW.ronda_id;
  SELECT torneo_id INTO torneo_local FROM torneo_equipos WHERE id = NEW.torneo_equipo_local_id;
  SELECT torneo_id INTO torneo_visitante FROM torneo_equipos WHERE id = NEW.torneo_equipo_visitante_id;

  IF torneo_local IS DISTINCT FROM torneo_de_ronda
     OR torneo_visitante IS DISTINCT FROM torneo_de_ronda THEN
    RAISE EXCEPTION 'Los dos equipos deben pertenecer al torneo de la ronda';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM partidos
    WHERE ronda_id = NEW.ronda_id
      AND id <> NEW.id
      AND (
        torneo_equipo_local_id IN (NEW.torneo_equipo_local_id, NEW.torneo_equipo_visitante_id)
        OR torneo_equipo_visitante_id IN (NEW.torneo_equipo_local_id, NEW.torneo_equipo_visitante_id)
      )
  ) THEN
    RAISE EXCEPTION 'Un equipo no puede jugar mas de un partido en la misma ronda';
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION fn_validar_supervisor()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM fn_exigir_rol(NEW.usuario_id, 'SUPERVISOR');
  RETURN NEW;
END;
$$;

CREATE FUNCTION fn_validar_solicitud()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  visibilidad_torneo text;
  organizador uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM fn_exigir_rol(NEW.usuario_id, 'JUGADOR');

    SELECT visibilidad INTO visibilidad_torneo
    FROM torneos
    WHERE id = NEW.torneo_id;

    IF visibilidad_torneo IS DISTINCT FROM 'privado' THEN
      RAISE EXCEPTION 'Solo se solicita el ingreso a un torneo privado';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM torneo_participantes
      WHERE torneo_id = NEW.torneo_id
        AND usuario_id = NEW.usuario_id
    ) THEN
      RAISE EXCEPTION 'El usuario ya participa de ese torneo';
    END IF;

    IF NEW.estado <> 'pendiente' THEN
      RAISE EXCEPTION 'Una solicitud nueva queda pendiente';
    END IF;

    RETURN NEW;
  END IF;

  IF NEW.torneo_id IS DISTINCT FROM OLD.torneo_id
     OR NEW.usuario_id IS DISTINCT FROM OLD.usuario_id THEN
    RAISE EXCEPTION 'No se puede cambiar el torneo ni el usuario de una solicitud';
  END IF;

  IF OLD.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'La solicitud ya fue resuelta';
  END IF;

  IF NEW.estado NOT IN ('aceptada', 'rechazada') THEN
    RAISE EXCEPTION 'Una solicitud pendiente solo pasa a aceptada o rechazada';
  END IF;

  IF NEW.resuelta_por IS NULL THEN
    RAISE EXCEPTION 'Falta quien resuelve la solicitud';
  END IF;

  SELECT organizador_id INTO organizador
  FROM torneos
  WHERE id = NEW.torneo_id;

  IF NEW.resuelta_por <> organizador
     AND NOT EXISTS (
       SELECT 1
       FROM torneo_supervisores
       WHERE torneo_id = NEW.torneo_id
         AND usuario_id = NEW.resuelta_por
     ) THEN
    -- Si no es organizador ni supervisor del torneo, solo el superadmin puede resolver.
    PERFORM fn_exigir_rol(NEW.resuelta_por, 'SADMIN');
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION fn_validar_pronostico()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  torneo_del_partido uuid;
BEGIN
  PERFORM fn_exigir_rol(NEW.usuario_id, 'JUGADOR');

  SELECT r.torneo_id
  INTO torneo_del_partido
  FROM partidos p
  JOIN rondas r ON r.id = p.ronda_id
  WHERE p.id = NEW.partido_id;

  IF NEW.cargado_por_usuario_id <> NEW.usuario_id
     AND NOT EXISTS (
       SELECT 1
       FROM torneo_supervisores
       WHERE torneo_id = torneo_del_partido
         AND usuario_id = NEW.cargado_por_usuario_id
     ) THEN
    RAISE EXCEPTION 'El pronostico solo puede cargarlo el jugador o el supervisor del torneo';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM torneo_participantes
    WHERE torneo_id = torneo_del_partido
      AND usuario_id = NEW.usuario_id
  ) THEN
    RAISE EXCEPTION 'El jugador no participa de ese torneo';
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION fn_validar_posicion()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM torneo_participantes
    WHERE torneo_id = NEW.torneo_id
      AND usuario_id = NEW.usuario_id
  ) THEN
    RAISE EXCEPTION 'La posicion corresponde a un participante del torneo';
  END IF;

  RETURN NEW;
END;
$$;

CREATE FUNCTION fn_borrar_posicion_al_salir()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM posiciones
  WHERE torneo_id = OLD.torneo_id
    AND usuario_id = OLD.usuario_id;

  RETURN OLD;
END;
$$;

CREATE TRIGGER usuarios_set_updated_at
  BEFORE UPDATE ON usuarios
  FOR EACH ROW EXECUTE PROCEDURE fn_set_updated_at();

CREATE TRIGGER deportes_set_updated_at
  BEFORE UPDATE ON deportes
  FOR EACH ROW EXECUTE PROCEDURE fn_set_updated_at();

CREATE TRIGGER plantillas_puntuacion_set_updated_at
  BEFORE UPDATE ON plantillas_puntuacion
  FOR EACH ROW EXECUTE PROCEDURE fn_set_updated_at();

CREATE TRIGGER torneos_set_updated_at
  BEFORE UPDATE ON torneos
  FOR EACH ROW EXECUTE PROCEDURE fn_set_updated_at();

CREATE TRIGGER torneos_validar
  BEFORE INSERT OR UPDATE ON torneos
  FOR EACH ROW EXECUTE PROCEDURE fn_validar_torneo();

CREATE TRIGGER equipos_set_updated_at
  BEFORE UPDATE ON equipos
  FOR EACH ROW EXECUTE PROCEDURE fn_set_updated_at();

CREATE TRIGGER equipos_validar_nombre
  BEFORE UPDATE OF nombre ON equipos
  FOR EACH ROW EXECUTE PROCEDURE fn_validar_nombre_equipo();

CREATE TRIGGER torneo_equipos_validar
  BEFORE INSERT OR UPDATE ON torneo_equipos
  FOR EACH ROW EXECUTE PROCEDURE fn_validar_torneo_equipo();

CREATE TRIGGER torneo_supervisores_validar
  BEFORE INSERT OR UPDATE ON torneo_supervisores
  FOR EACH ROW EXECUTE PROCEDURE fn_validar_supervisor();

CREATE TRIGGER torneo_solicitudes_validar
  BEFORE INSERT OR UPDATE ON torneo_solicitudes
  FOR EACH ROW EXECUTE PROCEDURE fn_validar_solicitud();

CREATE TRIGGER rondas_validar
  BEFORE INSERT OR UPDATE ON rondas
  FOR EACH ROW EXECUTE PROCEDURE fn_validar_ronda();

CREATE TRIGGER partidos_set_updated_at
  BEFORE UPDATE ON partidos
  FOR EACH ROW EXECUTE PROCEDURE fn_set_updated_at();

CREATE TRIGGER partidos_validar
  BEFORE INSERT OR UPDATE ON partidos
  FOR EACH ROW EXECUTE PROCEDURE fn_validar_partido();

CREATE TRIGGER pronosticos_set_updated_at
  BEFORE UPDATE ON pronosticos
  FOR EACH ROW EXECUTE PROCEDURE fn_set_updated_at();

CREATE TRIGGER pronosticos_validar
  BEFORE INSERT OR UPDATE ON pronosticos
  FOR EACH ROW EXECUTE PROCEDURE fn_validar_pronostico();

CREATE TRIGGER posiciones_set_updated_at
  BEFORE UPDATE ON posiciones
  FOR EACH ROW EXECUTE PROCEDURE fn_set_updated_at();

CREATE TRIGGER posiciones_validar
  BEFORE INSERT OR UPDATE ON posiciones
  FOR EACH ROW EXECUTE PROCEDURE fn_validar_posicion();

CREATE TRIGGER torneo_participantes_borrar_posicion
  AFTER DELETE ON torneo_participantes
  FOR EACH ROW EXECUTE PROCEDURE fn_borrar_posicion_al_salir();

-- ---------------------------------------------------------------------------
-- Datos iniciales
-- ---------------------------------------------------------------------------

INSERT INTO roles (nombre) VALUES
  ('SADMIN'),
  ('ADMIN'),
  ('SUPERVISOR'),
  ('JUGADOR'),
  ('INVITADO');

COMMIT;
