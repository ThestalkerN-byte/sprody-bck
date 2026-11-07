## Why

La tabla `torneo_supervisores` existe en el esquema pero no tiene ninguna ruta: hoy un supervisor de torneo solo existe si alguien lo carga a mano en la base. Tener el rol `SUPERVISOR` solo habilita rutas; sin una fila en `torneo_supervisores` el usuario no puede aceptar solicitudes de ingreso ni cargar pronósticos de nadie. Hace falta que el organizador del torneo pueda gestionar a sus supervisores por la API.

## What Changes

- Nueva ruta `POST /torneos/:torneoId/supervisores` (body `{ "usuarioId": "<uuid>" }`) para asignar un supervisor a un torneo. Responde 201 con el supervisor asignado.
- Nueva ruta `DELETE /torneos/:torneoId/supervisores/:usuarioId` para quitar un supervisor del torneo. Responde 204.
- Asignar le otorga al usuario el rol `SUPERVISOR` si no lo tenía (en la misma transacción que la asignación).
- Nueva ruta `GET /torneos/:torneoId/supervisores` para listar los supervisores del torneo (`usuarioId`, `email`, `nombre`, `apellido`, `asignadoEn`).
- Autorización por torneo en el caso de uso: asignar y quitar solo pueden el organizador de ese torneo y el `SADMIN`. Listar lo pueden además los supervisores de ese torneo (mismo criterio que listar solicitudes). El rol `SUPERVISOR` solo habilita la ruta; la pertenencia al torneo se valida en el caso de uso.
- Tres casos de uso nuevos sin Nest en `src/application/tournaments/` (`AssignSupervisor`, `RemoveSupervisor`, `ListSupervisors`), errores propios nuevos traducidos por `TournamentErrorFilter`.
- Se amplía el puerto `TournamentSupervisorRepository` (hoy solo `isSupervisorOf`) con alta, baja, listado y búsqueda por usuario, más su implementación Postgres.
- Se generaliza el mensaje de `NotTournamentOrganizerError` (hoy habla solo del link de invitación) porque ahora lo comparten más casos de uso.
- Sin cambios de esquema SQL: la tabla, la PK `(torneo_id, usuario_id)`, el `UNIQUE (usuario_id)` y el trigger `fn_validar_supervisor` ya alcanzan.
- No hay cambios **BREAKING**.

## Capabilities

### New Capabilities
- `tournament-supervisors`: asignar, quitar y listar los supervisores de un torneo, con sus reglas de autorización y de integridad (un supervisor pertenece a un solo torneo).

### Modified Capabilities
<!-- Ninguna: openspec/specs/ está vacío; el comportamiento de solicitudes de ingreso ya existe y no cambia. -->

## Supuestos

Decididos por criterio propio, para que el usuario los revise:

1. **Asignar otorga el rol `SUPERVISOR` si falta** (decisión del usuario: los supervisores son los "ayudantes" del organizador). Solo suma ese rol y conserva los que el usuario ya tenga; si ya lo tiene, no cambia nada. El alta del rol y de la asignación ocurren en una sola transacción: si la asignación falla (409), el rol no se otorga. Solo pueden hacerlo el organizador de ese torneo y el `SADMIN`. Otorgar otros roles sigue siendo exclusivo de `SADMIN` con `PATCH /usuarios/:id/roles`.
2. **Un supervisor, un solo torneo** (por el `UNIQUE (usuario_id)`). Si el usuario ya supervisa otro torneo, 409; si ya supervisa este mismo, también 409 (no es idempotente, así el cliente se entera).
3. **El organizador no puede ser supervisor de su propio torneo**: 409, porque ya tiene todos los permisos y la fila sería redundante.
4. **Un participante del torneo sí puede ser su supervisor.** El esquema no lo prohíbe y prohibirlo obligaría a tocar también el flujo de ingreso. Queda anotado como riesgo (un supervisor puede cargar pronósticos de otros y, siendo participante, los suyos).
5. **Quitar nunca se bloquea por pronósticos.** `pronosticos.cargado_por_usuario_id` apunta a `usuarios` (ON DELETE RESTRICT), no a `torneo_supervisores`, así que borrar la fila no toca los pronósticos ya cargados: quedan intactos. Quitar tampoco le saca el rol `SUPERVISOR` al usuario.
6. **Quitar a alguien que no es supervisor de ese torneo**: 404.
7. **Usuario inexistente al asignar**: 404. `usuarioId` o `torneoId` mal formados: 400 (ParseUUIDPipe y validación del DTO).
8. **Listar** devuelve `usuarioId`, `email`, `nombre`, `apellido`, `asignadoEn` (ISO), ordenado por `asignadoEn` ascendente. Pueden listar el organizador, el `SADMIN` y los supervisores del torneo (por eso la ruta lleva `@Roles('ADMIN', 'SUPERVISOR')`); otros reciben 403.
9. **Códigos y rutas** según lo que ya usa `TournamentErrorFilter`: 404 no existe, 403 sin permisos, 409 conflicto.
10. No se valida que el usuario esté `activo`; se mantiene igual que el resto de los casos de uso de torneos.

## Preguntas abiertas

- ¿Se quiere impedir que un participante del torneo sea también su supervisor (supuesto 4)? Si la respuesta es sí, cambia el alcance: hay que agregar la regla en ambos sentidos (asignar e ingresar).
- (Resuelta) ¿El organizador puede dar el rol `SUPERVISOR`? Sí: se otorga al asignar (supuesto 1).

## Impact

- Código nuevo: `src/application/tournaments/` (3 casos de uso, errores, spec con fakes), `src/torneos/` (DTO, presenter, rutas del controller, filtro), `src/infrastructure/persistence/pg-tournament-supervisor.repository.ts`, `src/domain/tournament-join-request/tournament-supervisor.repository.ts`.
- `TorneosModule` suma proveedores (`UserRepository`, `RoleRepository` y los tres casos de uso).
- `IMPLEMENTATION_PLAN.md`: nueva sección y se saca el "Pendiente" de la sección 7.
- API: 3 rutas nuevas bajo `/torneos`. Base de datos: sin cambios.
