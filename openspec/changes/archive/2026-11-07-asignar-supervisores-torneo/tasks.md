## 1. Dominio y puerto

- [x] 1.1 Agregar `SupervisorSummary` (userId, email, name, lastName, assignedAt) en `src/domain/tournament-supervisor/` y verificar que compila con `npm run build`
- [x] 1.2 Ampliar `TournamentSupervisorRepository` con `findByUserId`, `add`, `remove` y `listByTournament`, y verificar que los fakes existentes de los specs fallan por tipos hasta completarlos (`npm run build`)

## 2. Errores de aplicación

- [x] 2.1 Agregar a `src/application/tournaments/errors.ts` `SupervisorUserNotFoundError`, `SupervisorNotFoundError`, `AlreadySupervisorError` y `OrganizerCannotBeSupervisorError`, y verificar que extienden `TournamentApplicationError`
- [x] 2.2 Generalizar el mensaje de `NotTournamentOrganizerError` y ajustar los tests que dependan del texto; verificar con `npm test`

## 3. Casos de uso (sin Nest)

- [x] 3.1 Implementar `AssignSupervisor` en `src/application/tournaments/assign-supervisor.ts` con el orden de validaciones del design y verificar con su spec
- [x] 3.2 Implementar `RemoveSupervisor` (`assertIsOrganizer`, 404 si no era supervisor) y verificar con su spec
- [x] 3.3 Implementar `ListSupervisors` (`assertCanManage`) y verificar con su spec
- [x] 3.4 Ampliar el `MemSupervisors` fake y agregar fakes de usuarios y roles en `tournaments.use-cases.spec.ts` (o spec nuevo) cubriendo todos los escenarios de `specs/tournament-supervisors/spec.md`: organizador y SADMIN ok; ADMIN ajeno y SUPERVISOR 403; torneo/usuario inexistente 404; sin rol SUPERVISOR se le otorga conservando sus roles y si la asignación falla no se otorga; ya supervisor de otro/este torneo 409; organizador 409; quitar inexistente 404; lista vacía; supervisor del torneo lista y supervisor de otro 403; `npm test` en verde

## 4. Persistencia Postgres

- [x] 4.1 Implementar en `PgTournamentSupervisorRepository` `findByUserId`, `add` (en `withTransaction`: otorga el rol `SUPERVISOR` con `ON CONFLICT DO NOTHING` y luego inserta la asignación, traduciendo 23505 con `isUniqueViolation` a `AlreadySupervisorError`), `remove` (por `rowCount`) y `listByTournament` (JOIN con `usuarios`, orden por `asignado_en`); verificar con un spec del repo con `db` mockeado, siguiendo el estilo de los otros repos Pg

## 5. HTTP

- [x] 5.1 Crear `AssignSupervisorDto` (usuarioId UUID) y `supervisor.presenter.ts`; verificar con tests del DTO/presenter o del controller
- [x] 5.2 Agregar al `TorneosController` `POST :torneoId/supervisores` (`@Roles('ADMIN')`), `DELETE :torneoId/supervisores/:usuarioId` (`@Roles('ADMIN')`, 204) y `GET :torneoId/supervisores` (`@Roles('ADMIN', 'SUPERVISOR')`) con `ParseUUIDPipe`; verificar con `torneos.controller.spec.ts` (metadatos de roles, códigos y delegación al caso de uso)
- [x] 5.3 Traducir los errores nuevos en `TournamentErrorFilter` (404/409) y verificar con `tournament-error.filter.spec.ts`

## 6. Cableado del módulo

- [x] 6.1 Registrar en `TorneosModule` `UserRepository` (Pg) y los tres casos de uso con `useFactory`; verificar con `torneos.module.spec.ts` y `npm run build`

## 7. Documentación y verificación final

- [x] 7.1 Actualizar `IMPLEMENTATION_PLAN.md`: nueva sección con las rutas, roles, códigos y reglas, y reemplazar el "Pendiente" de la sección 7 por una referencia a ella
- [x] 7.2 Correr `npm run lint`, `npm test` y `npm run build` completos y verificar que pasan sin errores
- [x] 7.3 Probar a mano contra una base con el esquema cargado: asignar, listar, aceptar una solicitud como el nuevo supervisor, quitar y reintentar (403 tras quitar), y verificar los códigos 201/200/204/403/409
