## Why

`POST /torneos` y `PATCH /torneos/:torneoId` hoy responden 501. Sin ellos no existen torneos que se puedan crear desde la API: el ingreso de jugadores, las solicitudes y el link de invitación (ya implementados) no tienen sobre qué operar fuera de datos cargados a mano. Es el siguiente paso natural de la rama `dev-torneo-visibilidad`.

## What Changes

- `POST /torneos` crea un torneo cuyo organizador es el usuario autenticado. En una sola transacción inserta el torneo, copia las reglas de la plantilla elegida a `torneo_reglas_puntuacion` y genera las `cantidad_rondas` rondas (1..N).
- `PATCH /torneos/:torneoId` edita parcialmente un torneo. Solo el organizador de ese torneo o un SADMIN; un ADMIN de otro torneo recibe 403.
- Algunos campos (deporte, formato, cantidad de rondas) se congelan cuando el torneo ya tiene participantes, equipos o partidos; intentar cambiarlos devuelve 409.
- Cambiar la visibilidad respeta el CHECK de `token_invitacion`: pasar a público borra el token; pasar a privado no genera uno (se usa `POST /torneos/:torneoId/invitacion`).
- Nuevos errores de aplicación y su traducción a HTTP en `TournamentErrorFilter`.
- `IMPLEMENTATION_PLAN.md` deja de decir que ambas rutas responden 501.
- No hay cambios de esquema SQL.

## Capabilities

### New Capabilities
- `tournament-management`: alta y edición de torneos por su organizador (o SADMIN), con copia de reglas de puntuación, generación de rondas, reglas de visibilidad y congelamiento de campos estructurales.

### Modified Capabilities
<!-- Ninguna: openspec/specs está vacío; el ingreso e invitación no cambian de comportamiento. -->

## Impact

- Código: `src/application/tournaments/` (casos de uso `CreateTournament`, `UpdateTournament`, errores), `src/domain/tournament-join-request/tournament.repository.ts` (puerto) y un puerto de catálogo nuevo, `src/infrastructure/persistence/pg-tournament.repository.ts`, `src/torneos/` (DTOs, presenter, controller, filtro, módulo).
- API: `POST /torneos` (201) y `PATCH /torneos/:torneoId` (200); roles `ADMIN` (SADMIN pasa por `RolesGuard`).
- Sin dependencias nuevas ni migración de base.

## Supuestos

Decididos por criterio propio; revisar:

1. Campos del POST: `nombre`, `deporteId`, `formato`, `visibilidad`, `cantidadRondas` obligatorios; `plantillaId`, `ciudad`, `complejo`, `fechaLimitePronosticos`, `criterioDesempate` (único valor hoy, default `puntos_aciertos_fecha`) y `puestosConPremio` (default 0) opcionales.
2. `plantillaId` es opcional: sin plantilla el torneo se crea sin reglas copiadas. La plantilla no se puede cambiar después con el PATCH (queda fuera de alcance editar reglas de puntuación de un torneo).
3. `cantidadRondas` entre 1 y 100.
4. Un deporte o plantilla inexistente o inactivo responde 400 (error de campo), no 404.
5. Congelamiento: `deporteId` y `formato` no se editan si el torneo tiene participantes, equipos o partidos; `cantidadRondas` no se edita si hay partidos (sin partidos se agregan o borran rondas vacías en la misma transacción).
6. Pasar de privado a público con solicitudes pendientes: las solicitudes quedan como están (no se aceptan solas).
7. Las respuestas no exponen `token_invitacion`.
8. El PATCH es parcial: un body vacío es 400; `ciudad`, `complejo` y `fechaLimitePronosticos` aceptan `null` para vaciarlos.

## Preguntas abiertas

- ¿Se quiere que un SADMIN pueda crear un torneo en nombre de otro ADMIN (campo `organizadorId`)? Se asume que no: el organizador es siempre quien crea.
- ¿`fechaLimitePronosticos` debe ser futura al crear? Se asume que sí al crear y al editarla.
