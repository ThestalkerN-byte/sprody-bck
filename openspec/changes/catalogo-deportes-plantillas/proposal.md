# Catálogo de deportes y plantillas de puntuación (del sistema y personalizadas)

## Por qué
`POST /torneos` exige `deporteId` (y acepta `plantillaId`), pero el back no expone ningún listado: el front hardcodea UUIDs. Las tablas de catálogo están vacías y sin seed, así que en una base nueva no se puede crear un torneo.

Objetivo de producto: **por defecto** cada deporte trae las plantillas que se usan hoy (Clásica y Exacta). La posibilidad de tener más de una plantilla existe para que **un organizador arme su plantilla personalizada y la aplique a los torneos que quiera**.

## Qué cambia (este cambio)
- **Modelo**:
  - Cada plantilla pertenece a un deporte (`deporte_id NOT NULL`).
  - Cada plantilla tiene un dueño opcional (`organizador_id`): `NULL` = plantilla del sistema; con valor = plantilla personalizada de ese organizador.
- `GET /deportes` (público): deportes activos.
- `GET /plantillas?deporteId=` (ADMIN/SADMIN):
  - Un ADMIN ve las del sistema más las propias.
  - Un SADMIN ve todas.
  - Cada plantilla trae `tipo` (`sistema` | `personalizada`) y sus reglas.
- `POST /torneos` y `PATCH /torneos/:id` validan que la plantilla:
  - esté activa;
  - sea del deporte del torneo;
  - sea del sistema o del organizador del torneo.
  - `PATCH` acepta `plantillaId` mientras no haya partidos jugados.
- Trigger `fn_validar_torneo` con las mismas reglas (defensa en profundidad).
- Migración idempotente `2026-11-28-catalogo-deportes-plantillas.sql`:
  - columnas, FKs e índices únicos;
  - backfill: lo existente pasa a ser del sistema;
  - seed por nombre con UUIDs generados por la base.
- **Regla para el front**: los selects de deporte y plantilla se llenan siempre desde `GET /deportes` y `GET /plantillas?deporteId=`, sin ids ni nombres fijos.

## Cambio siguiente (propuesto): `plantillas-personalizadas`
ABM de plantillas personalizadas: `POST /plantillas`, `PATCH /plantillas/:id` y `DELETE /plantillas/:id` (baja lógica). El modelo queda listo en este cambio, así que el siguiente no necesita migración de estructura. Boceto en design.md, "Fase 2".

## Fuera de alcance
- ABM de deportes.
- ABM de plantillas (ver "Cambio siguiente").
- Plantilla "Por fase (grupos + eliminación)": se posterga.

## Impacto
- **Ruptura en el front**: los UUID hardcodeados no existen en bases nuevas o recién sembradas. `POST /torneos` responde 400 hasta que el front lea los ids de los GET. Desplegar back y front juntos.
- `schema.sql` cambia (columnas, FKs, índices, trigger), sin datos.
- Los torneos existentes no se tocan: sus reglas ya están copiadas en `torneo_reglas_puntuacion`.
