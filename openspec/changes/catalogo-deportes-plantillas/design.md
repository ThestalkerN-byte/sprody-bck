# Diseño: catálogo de deportes y plantillas (sistema + personalizadas)

## Decisiones aprobadas
| # | Decisión |
|---|---|
| D1 | `GET /deportes` pública: `@Public()` + `@Throttle` 60/min, como `GeoController`. |
| D2 | `GET /plantillas` con `@Roles('ADMIN')` (SADMIN pasa por `RolesGuard`) y `@Throttle` 60/min (`PLANTILLAS_POR_MINUTO`). |
| D3 | Reglas como `reglas: { resultadoExacto, aciertoGanador }`, armadas con `scoringRulesFromRows`. Una regla ausente vale 0. |
| D4 | Relación 1:N plantilla → deporte: `plantillas_puntuacion.deporte_id NOT NULL`. |
| D5 | Array plano, sin paginado. |
| D6 | Orden: deportes `lower(nombre), id`. Plantillas: deporte, primero las del sistema, luego `lower(nombre), id`. |
| D7 | `Cache-Control`: `/deportes` → `public, max-age=300`; `/plantillas` → `private, no-cache` + `Vary: Origin, Authorization, Cookie` (revisión de seguridad: con `max-age=60` el navegador reusaba la lista de otra sesión; ver d36). |
| D8 / D19 | UUIDs nuevos generados por la base (`gen_random_uuid()`), distintos en cada ambiente. Idempotencia por nombre. |
| D11 | El seed no pisa cambios del administrador. |
| D12 | Una plantilla activa sin reglas se lista con 0/0. |
| D14 | `schema.sql` lleva la estructura; los datos van solo en la migración. |
| D15 | Puertos nuevos de lectura en `src/catalogo/`; `TournamentCatalog` cambia solo para validar. |
| D17 | `deporteId` opcional en `GET /plantillas`. |
| D18 | `PATCH /torneos/:id` acepta `plantillaId` mientras no haya partidos jugados (409); re-copia las reglas bajo `lockTournament`. |
| D21 | El trigger también valida. |

## Regla para el front (D19)
Los selects de **deporte** y **plantilla** se llenan **siempre** de forma genérica:
- Deportes: `GET /deportes`.
- Plantillas: `GET /plantillas?deporteId=<deporte elegido>`. Se vuelven a pedir al cambiar el deporte.
- Se muestra `nombre`, se envía `id`. El front puede agrupar por `tipo` ("Del sistema" / "Mis plantillas") y mostrar los puntos de `reglas`.
- **Prohibido**: ids fijos, mapas nombre→id, nombres hardcodeados (ni "Fútbol" ni "Clásica") o suponer cuántas opciones hay. La lista puede estar vacía (sin plantillas, el torneo se crea sin `plantillaId`), tener una opción o tener muchas.
- Valor por defecto del select de plantilla: la primera del sistema que devuelva la API (el orden lo fija el back).

## Modelo
```
plantillas_puntuacion
  deporte_id     uuid NOT NULL  FK deportes(id)  ON DELETE RESTRICT
  organizador_id uuid NULL      FK usuarios(id)  ON DELETE RESTRICT   -- NULL = del sistema
UNIQUE (deporte_id, lower(nombre))                 WHERE organizador_id IS NULL      -- sistema
UNIQUE (organizador_id, deporte_id, lower(nombre)) WHERE organizador_id IS NOT NULL  -- personalizadas
INDEX  (organizador_id) WHERE organizador_id IS NOT NULL
```
- **Por qué una columna nullable y no una tabla aparte**:
  - Una plantilla personalizada es igual a una del sistema (deporte, nombre, reglas). Solo cambia quién la ve y quién la usa.
  - `torneos.plantilla_id`, `reglas_puntuacion` y la copia a `torneo_reglas_puntuacion` siguen iguales.
- **Por qué dos índices parciales**: el nombre es único entre las del sistema de un deporte y, por separado, dentro de las de cada organizador. Un organizador puede llamar "Clásica" a la suya sin chocar con la del sistema.
- `ON DELETE RESTRICT` en `organizador_id`, igual que `torneos.organizador_id`.

## Qué ve cada uno en `GET /plantillas`
| Rol | Ve |
|---|---|
| ADMIN | del sistema activas + **sus** personalizadas activas |
| SADMIN | todas las activas (sistema + de cualquier organizador), ver d24 |

Siempre solo plantillas activas de deportes activos, filtradas por `deporteId` si viene.

Item:
```json
{
  "id": "<uuid>",
  "deporteId": "<uuid>",
  "nombre": "Clásica",
  "descripcion": "3 puntos por resultado exacto; 1 por acertar ganador o empate.",
  "tipo": "sistema",
  "organizadorId": null,
  "reglas": { "resultadoExacto": 3, "aciertoGanador": 1 }
}
```
- `tipo` se deriva de `organizador_id IS NULL`.
- `organizadorId` es un id de usuario, que ya sale público en `PublicTournament`. No es un campo sensible para `no-sensitive-in-presenter`: no hay email ni nombre del dueño, así que el presenter no necesita ser `-admin`.
- Para un ADMIN, `organizadorId` es `null` o su propio id.

Errores: 400 (uuid mal formado o param extra), 401, 403, 429.

## Validación en `POST /torneos` y `PATCH /torneos/:id`
"Organizador del torneo" es el que lo crea en POST y `tournament.organizerId` en PATCH. Si un SADMIN edita un torneo ajeno, vale la plantilla del dueño del torneo, no la del SADMIN (d26).

| Caso | Respuesta |
|---|---|
| `plantillaId` inexistente, inactiva o **personalizada de otro organizador** | 400 `plantillaId`: "La plantilla no existe o no está disponible" (mismo mensaje: no confirma que exista una plantilla ajena, d25) |
| Plantilla disponible pero de otro deporte | 400 `plantillaId`: "La plantilla no corresponde al deporte del torneo" |
| `deporteId` inválido | 400 `deporteId`; se saltea el chequeo de pertenencia |
| PATCH cambia el deporte, la plantilla actual es de otro deporte y no se envía `plantillaId` | 400 `plantillaId`: "La plantilla del torneo es de otro deporte: elegí una del nuevo deporte" |
| PATCH cambia `plantillaId` con partidos jugados | 409 |
| PATCH `plantillaId` igual a la actual | no-op |

- `TournamentCatalog.findTemplate(id): Promise<{ active: boolean; sportId: UUID; ownerId: UUID \| null } \| null>` reemplaza a `isTemplateAvailable`.
- La regla vive en un helper puro de dominio, `templateUsableFor(template, { sportId, organizerId })`, que devuelve `'ok' | 'unavailable' | 'wrong-sport'` y usan Create y Update.
- **Trigger** `fn_validar_torneo`: en INSERT, o si cambia `plantilla_id` o `deporte_id`, con `plantilla_id IS NOT NULL`, exige
  `EXISTS (SELECT 1 FROM plantillas_puntuacion WHERE id = NEW.plantilla_id AND activa AND deporte_id = NEW.deporte_id AND (organizador_id IS NULL OR organizador_id = NEW.organizador_id))`.
- Torneos existentes: no se re-validan; solo se valida al cambiar deporte o plantilla.

## Capas
- **Dominio**:
  - `ScoringTemplate` gana `sportId` y `ownerId: UUID | null`, más el getter `isSystem`.
  - `SportRepository.listActive()`.
  - `ScoringTemplateRepository.listVisible({ sportId?, viewerId, all })`.
  - `templateUsableFor`.
- **Aplicación**:
  - `ListSports`.
  - `ListScoringTemplates`: decide `all = roles.includes('SADMIN')`.
  - Ajustes en `CreateTournament` y `UpdateTournament`.
- **Infraestructura**:
  - `PgSportRepository`.
  - `PgScoringTemplateRepository`, con un solo SQL literal: `WHERE p.activa AND d.activo AND ($1::uuid IS NULL OR p.deporte_id = $1) AND ($3::boolean OR p.organizador_id IS NULL OR p.organizador_id = $2)`, `LEFT JOIN reglas_puntuacion`, agrupado en TS.
  - `PgTournamentCatalog.findTemplate`.
  - `PgTournamentRepository.update`: re-copia de reglas bajo lock.
- **HTTP**:
  - `src/catalogo/`: `CatalogoModule`, `DeportesController`, `PlantillasController`, `ListScoringTemplatesQueryDto`, presenters y response DTOs.
  - `UpdateTournamentDto.plantillaId`.
  - Swagger documenta visibilidad y validación.

## Migración `database/migrations/2026-11-28-catalogo-deportes-plantillas.sql`
Una transacción. Correrla con la API detenida y antes del deploy.
1. `ADD COLUMN IF NOT EXISTS deporte_id uuid`, `ADD COLUMN IF NOT EXISTS organizador_id uuid`. FKs dentro de `DO $$ … IF NOT EXISTS (pg_constraint) … $$`.
2. **Lo existente pasa a ser del sistema**: las columnas nuevas nacen en `NULL`, así que las plantillas previas quedan con `organizador_id NULL`, sin paso extra.
3. **Deporte de lo existente** (d27): solo para `deporte_id IS NULL`.
   - Si la plantilla la usan torneos de un solo deporte, toma ese deporte.
   - Si la usan torneos de varios deportes, toma el deporte con más torneos.
   - Si no la usa ningún torneo, se aborta con la lista para asignarla a mano.
4. `SET NOT NULL` en `deporte_id`. Chequeo de duplicados (aborta con nombres) y creación de los dos índices únicos parciales y el de `organizador_id`.
5. `CREATE OR REPLACE FUNCTION fn_validar_torneo()`.
6. `RAISE NOTICE` con la cantidad de torneos cuya plantilla es de otro deporte.
7. **Seed "por defecto"**, todo del sistema y por nombre:
   - Deportes: Fútbol (goles), Pádel (sets), Básquet (puntos), Tenis (sets). `ON CONFLICT DO NOTHING`.
   - Para cada uno de esos 4 deportes: **Clásica** (exacto 3, ganador 1) y **Exacta** (exacto 5, ganador 1). `INSERT … SELECT d.id … CROSS JOIN (VALUES …) ON CONFLICT DO NOTHING` (choca con el índice parcial del sistema).
   - Reglas: `ON CONFLICT (plantilla_id, codigo) DO NOTHING`, solo sobre plantillas del sistema con esos nombres.
   - Re-correrla no reactiva bajas ni pisa puntos (d28).

"Por defecto = las que se usan hoy" significa que las opciones que el front ofrecía como fijas (Clásica y Exacta) pasan a ser plantillas del sistema, una de cada por deporte, con los puntos con los que hoy se puntúa (3/1, el valor de los fixtures de prueba). "Por fase" no se siembra (d30).

## Fase 2 (cambio siguiente `plantillas-personalizadas`, boceto para decidir ya lo grueso)
- **Endpoints**, todos `@Roles('ADMIN')`, `@Throttle` de escritura 30/min:
  - `POST /plantillas` `{ deporteId, nombre, descripcion?, reglas: { resultadoExacto, aciertoGanador } }`. El dueño es quien la crea.
  - `PATCH /plantillas/:id` (nombre, descripcion, reglas; el deporte no se cambia).
  - `DELETE /plantillas/:id` = baja lógica (`activa = false`).
- **Permisos**:
  - Una personalizada solo la edita su dueño o un SADMIN. La de otro organizador responde 404, para no confirmar que existe.
  - Las del sistema solo las edita el SADMIN (d35).
- **Validaciones** (d31, d32):
  - `nombre`: 1 a 120 caracteres después de trim.
  - `descripcion`: hasta 500 caracteres.
  - Puntos: enteros de 0 a 100, `resultadoExacto >= aciertoGanador` y al menos uno mayor que 0.
  - Deporte activo.
  - Nombre único por (dueño, deporte): si ya existe, 409.
  - Hasta 20 personalizadas activas por organizador.
- **Concurrencia**:
  - El cupo se cuenta bajo `pg_advisory_xact_lock(hashtext('plantillas:' || organizador_id))`.
  - El PATCH hace `SELECT … FOR UPDATE` de la plantilla y reemplaza sus reglas en la misma transacción.
  - No toca tablas de torneo, así que no hace falta `lockTournament`.
- **Efecto sobre torneos** (d33):
  - Editar o dar de baja una plantilla **no cambia** torneos que ya la usan, porque sus reglas están copiadas.
  - Para aplicar la versión nueva, el organizador vuelve a elegirla en el torneo (`PATCH /torneos/:id` con `plantillaId`), lo que solo se permite sin partidos jugados.
  - Una plantilla dada de baja deja de ofrecerse, pero los torneos que la tienen siguen andando.
- **Cache**: con plantillas editables, `/plantillas` pasa a `private, no-cache` (revalida con ETag) (d36).

## Por fase (grupos + eliminación): qué implicaría (d30)
No es representable hoy, por cuatro razones:
- Las reglas solo tienen `resultado_exacto` y `acierto_ganador`.
- `torneos.formato` no admite un formato mixto.
- `rondas` y `partidos` no tienen fase.
- `scoring.ts` no conoce fases.

Habría que:
1. Agregar `rondas.fase` y el formato `grupos_eliminacion`, con el fixture de API y front.
2. Agregar reglas por fase, en una de dos variantes: (a) un multiplicador de eliminación en la plantilla, que es lo mínimo; (b) una columna `fase` en las reglas.
3. Cambiar `scorePrediction(…, phase)` en `scoring.ts`.
4. Definir los empates en eliminación: pronóstico a 90 minutos, o un clasificado por penales.
5. Hacer que `pg-match-result.repository.ts`, `standings-writer.ts` y `posiciones-consistencia.pg-spec.ts` lean la fase. `RECALC_TOTALS_SQL` no cambia.
6. Seed, `GET /plantillas` y front.

Alcance: con (a) y 90 minutos, entre 3 y 5 días; con (b) y penales, aproximadamente el doble. Encaja mejor como **plantilla personalizada con multiplicador** después de la Fase 2.

## Notas de implementación (diferencias con lo de arriba)
- **Ubicación de los puertos (D15):** los puertos de lectura nuevos quedan en el dominio, como `TournamentCatalog`: `src/domain/sport/sport.repository.ts` y `src/domain/scoring-template/scoring-template.repository.ts`. Los casos de uso van en `src/application/catalog/` y lo HTTP en `src/catalogo/`.
- **`templateUsableFor`** vive en `src/domain/scoring-template/template-usability.ts`. Chequea el dueño antes que el deporte: una plantilla ajena nunca responde `wrong-sport`, así el error no revela su deporte (d25). Los mensajes están en `src/application/tournaments/template-check.ts`.
- **Lock del PATCH (D18):** `PgTournamentRepository.update` ya toma `SELECT … FROM torneos WHERE id = $1 FOR UPDATE` (choca con el `FOR NO KEY UPDATE` de `lockTournament`). Bajo ese lock revalida "sin partidos jugados" y re-copia las reglas: borra `torneo_reglas_puntuacion` del torneo y copia las de la plantilla nueva. No hace falta llamar además a `lockTournament`.
- **`PATCH plantillaId: null`** (agregado): deja el torneo sin plantilla y sin reglas, con la misma regla de "sin partidos jugados". Sin esto, un torneo no podría pasar a un deporte sin plantillas.
- **Cambio de deporte con la plantilla actual inactiva:** 400 en `plantillaId`, "La plantilla del torneo ya no está disponible: elegí una del nuevo deporte". Si no, lo rechazaría el trigger con un 500.
- **Seed de reglas (D11):** además de `ON CONFLICT (plantilla_id, codigo) DO NOTHING`, solo carga reglas en las plantillas del seed que no tienen ninguna. Así, re-correr la migración no completa una regla que el administrador sacó a propósito.
- **Backfill (d27):** si hay empate entre deportes, toma el menor `deporte_id`, para que el resultado sea determinista. La migración también aborta si hay personalizadas duplicadas. Hoy no puede pasar, pero cubre una re-corrida después de la Fase 2.
- **Hallazgo d25:** `GET /torneos` (tarjeta completa) exponía `plantillaId` a cualquiera en los torneos públicos, a los miembros en los privados y al SADMIN con `todos=true`. Con plantillas personalizadas, ese id le decía a Ana qué plantilla propia usa Beto (y cuáles de sus torneos comparten la misma). Revisión de seguridad: la consulta trae `plantilla_personalizada` y `ListTournaments` deja `plantillaId` en null si la plantilla es personalizada y quien mira no es el organizador del torneo ni un SADMIN. Las del sistema se siguen mostrando. Las respuestas de `POST`/`PATCH /torneos` incluyen `plantillaId`, pero solo las ve el organizador o un SADMIN. La tarjeta reducida de un privado no lo incluye.
- **PATCH con lectura vieja (revisión de seguridad):** el caso de uso arma el torneo con una lectura previa al lock. `PgTournamentRepository.update` solo escribe `plantilla_id` si el PATCH la cambia; si no, deja la que tiene la base bajo el `FOR UPDATE`. Antes, un PATCH de nombre en paralelo con un cambio de plantilla volvía a la plantilla vieja y dejaba las reglas copiadas de la nueva. Si el PATCH pide la plantilla que ya tiene la base, no re-copia.

## Riesgos
- Front roto hasta adaptarse (D8). Desplegar juntos.
- El backfill puede abortar en stage o prod (d27). Se resuelve a mano y se re-corre.
- `PATCH plantillaId` en paralelo con la carga de resultados: se revalida "sin partidos jugados" bajo `lockTournament`.
- La base de pg-spec es compartida: se afirma filtrando por ids propios, con nombres aleatorios.
