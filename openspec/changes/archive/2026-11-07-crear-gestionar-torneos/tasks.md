## 1. Dominio y puertos

- [x] 1.1 Agregar `Tournament.with(changes)` en `src/domain/tournament/tournament.ts` y un test en `tournament.model.spec.ts` que verifique que devuelve una instancia nueva con los campos cambiados y el resto intactos.
- [x] 1.2 Extender `TournamentRepository` (`src/domain/tournament-join-request/tournament.repository.ts`) con `create`, `update` y `usage`, y crear el puerto `TournamentCatalog` (`isSportAvailable`, `isTemplateAvailable`); verificar con `npx tsc --noEmit` (los fakes existentes de los specs se actualizan en 3.x).

## 2. Errores de aplicación

- [x] 2.1 Agregar `TournamentLockedError` y `NotAllowedToCreateTournamentError` en `src/application/tournaments/errors.ts` y generalizar el mensaje de `NotTournamentOrganizerError`; verificar que el spec existente de invitación sigue pasando.

## 3. Casos de uso (sin Nest)

- [x] 3.1 Implementar `CreateTournament` (`src/application/tournaments/create-tournament.ts`): exige ADMIN/SADMIN, valida campos con `ValidationFailedError`, chequea deporte y plantilla disponibles, fecha límite futura con `Clock`, organizador = actor, token `null`; verificar con specs usando fakes en `tournaments.use-cases.spec.ts` (alta pública, privada, sin plantilla, SUPERVISOR 403, rondas 0/101 en 400, deporte/plantilla inactivos en 400).
- [x] 3.2 Implementar `UpdateTournament` (`src/application/tournaments/update-tournament.ts`): 404, `assertIsOrganizer`, body vacío 400, merge parcial con `null` permitido, regla de visibilidad (público limpia token, privado no genera), congelamiento con `usage()` solo si el valor cambia; verificar con specs: organizador 200, otro ADMIN 403, SADMIN 200, inexistente 404, formato con participantes 409, rondas con partidos 409, mismo valor 200, privado a público sin token, público a privado sin token.
- [x] 3.3 Verificar que los casos de uso no importan nada de `@nestjs/*` y que `npx jest src/application/tournaments` pasa completo.

## 4. Persistencia

- [x] 4.1 Implementar `PgTournamentRepository.create`: transacción con INSERT en `torneos`, copia de reglas con `INSERT ... SELECT` desde `reglas_puntuacion` y rondas con `generate_series`; verificar contra una base de prueba que una falla en rondas deja cero filas (rollback).
- [x] 4.2 Implementar `PgTournamentRepository.update` (candado `FOR UPDATE`, borrar rondas sobrantes antes y agregar faltantes después, `updated_at = now()`, token incluido) y `usage`; verificar contra la base de prueba subiendo y bajando `cantidad_rondas`, y que con partidos lanza `TournamentLockedError`.
- [x] 4.3 Crear `PgTournamentCatalog` (`src/infrastructure/persistence/pg-tournament-catalog.repository.ts`) con deportes y plantillas `activo`/`activa`; verificar con una consulta de prueba sobre registros activos e inactivos.

## 5. HTTP

- [x] 5.1 Crear los DTO `CreateTournamentDto` y `UpdateTournamentDto` en `src/torneos/dto/` con `class-validator` y `@ApiProperty`; verificar con specs de DTO (campo faltante, enum inválido, campo desconocido rechazado, `null` aceptado en `ciudad` del PATCH).
- [x] 5.2 Crear `src/torneos/tournament.presenter.ts` (`toPublicTournament`, sin token) con un spec que verifique que no filtra `invitationToken`.
- [x] 5.3 Reemplazar los 501 de `crear()` y `gestionar()` en `TorneosController` por llamadas a los casos de uso (201 y 200); actualizar `torneos.controller.spec.ts` con casos de alta, edición y que sigan pasando los de unirse y solicitudes.
- [x] 5.4 Mapear `TournamentLockedError` (409) y `NotAllowedToCreateTournamentError` (403) en `tournament-error.filter.ts`; verificar con casos nuevos en `tournament-error.filter.spec.ts`.

## 6. Cableado y documentación

- [x] 6.1 Registrar `CreateTournament`, `UpdateTournament` y `TournamentCatalog` en `TorneosModule`; verificar con `torneos.module.spec.ts` y arrancando la app sin errores de inyección.
- [x] 6.2 Actualizar `IMPLEMENTATION_PLAN.md`: agregar la sección de creación y gestión de torneos con rutas, reglas y supuestos, y quitar la frase de que `POST /torneos` y `PATCH /torneos/:torneoId` responden 501; verificar leyendo el diff.
- [x] 6.3 Correr `npm run build`, `npm run lint` y `npx jest` completos y verificar que todo pasa.
