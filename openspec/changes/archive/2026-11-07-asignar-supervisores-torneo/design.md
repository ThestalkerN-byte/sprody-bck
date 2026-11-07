## Context

Ver `proposal.md` para el motivo y los supuestos. Estado actual relevante:

- `torneo_supervisores(torneo_id, usuario_id, asignado_en)`: PK `(torneo_id, usuario_id)`, `UNIQUE (usuario_id)` (un supervisor, un torneo), FKs a `torneos` y `usuarios` con `ON DELETE CASCADE`. El trigger `fn_validar_supervisor` llama `fn_exigir_rol(usuario, 'SUPERVISOR')`, que también acepta `SADMIN`.
- Quien consume la tabla: `fn_validar_solicitud` (un supervisor del torneo, el organizador o el SADMIN resuelven solicitudes) y `fn_validar_pronostico` (el supervisor del torneo puede cargar pronósticos de un jugador). `pronosticos.cargado_por_usuario_id` es FK a `usuarios` con `ON DELETE RESTRICT`: no depende de `torneo_supervisores`, así que quitar la fila no rompe pronósticos existentes. Si ese ex supervisor intentara después *modificar* un pronóstico que cargó, el trigger lo rechazaría (ya no es supervisor); es el comportamiento deseado.
- Código: `TournamentSupervisorRepository` (puerto, en `src/domain/tournament-join-request/`) solo tiene `isSupervisorOf`. Casos de uso sin Nest en `src/application/tournaments/` con `assertIsOrganizer` y `assertCanManage` en `tournament-access.ts`. Errores que extienden `TournamentApplicationError` y los traduce `TournamentErrorFilter` (404/403/409). Los roles se asignan solo con `PATCH /usuarios/:id/roles` (SADMIN).
- `TorneosModule` no tiene hoy `UserRepository` ni `RoleRepository`; `AuthModule` los provee pero solo exporta `TokenIssuer`.

## Goals / Non-Goals

**Goals:**
- Tres rutas (asignar, quitar, listar) con la arquitectura limpia del resto: caso de uso sin Nest, puerto + repo Pg, controller delgado, errores con filtro.
- Que la unicidad "un supervisor, un torneo" la garantice la base y la API la traduzca a 409 aun ante carreras.

**Non-Goals:**
- Cambios de esquema o de triggers.
- Quitar el rol `SUPERVISOR` al desasignar (asignar sí lo otorga; quitar no lo revoca). Otorgar cualquier otro rol.
- Implementar `POST /torneos` o `PATCH /torneos/:id` (siguen en 501).
- Notificar al usuario asignado o quitado.

## Decisions

1. **Casos de uso separados**: `AssignSupervisor`, `RemoveSupervisor`, `ListSupervisors`, igual que `ListJoinRequests`/`ResolveJoinRequest`. Alternativa: un solo servicio `ManageSupervisors`; se descartó para mantener un `execute` por clase como en el resto.
2. **Autorización**: asignar y quitar usan `assertIsOrganizer(actor, tournament)` (SADMIN pasa, el organizador pasa, supervisor y ADMIN ajeno dan 403). Listar usa `assertCanManage` (suma a los supervisores del torneo). Antes se busca el torneo (404 si no existe) para no filtrar existencia mediante un 403. `@Roles('ADMIN')` en asignar/quitar y `@Roles('ADMIN', 'SUPERVISOR')` en listar; el guard deja pasar al SADMIN.
3. **Orden de validaciones en `AssignSupervisor`**: torneo existe (404) → autorización (403) → usuario existe (404, `SupervisorUserNotFoundError`) → no es el organizador (409) → no supervisa ya un torneo (409, distinguiendo "este mismo" de "otro" solo en el mensaje) → `addGrantingSupervisorRole` (otorga el rol si falta y crea la asignación en una transacción). Se prefiere chequear primero con `findByUserId` para dar un mensaje claro y, además, atrapar la violación de unicidad (`isUniqueViolation`, código 23505, ya existe en `pg-errors.ts`) en el repo para la carrera, traduciéndola al mismo error de dominio.
4. **Puerto ampliado** (`TournamentSupervisorRepository`): `isSupervisorOf` (existente), `findByUserId(userId): Promise<TournamentSupervisor | null>`, `add(supervisor: TournamentSupervisor): Promise<void>` (otorga el rol `SUPERVISOR` si falta y crea la asignación en una transacción), `remove(tournamentId, userId): Promise<boolean>` (true si borró una fila) y `listByTournament(tournamentId): Promise<SupervisorSummary[]>`. El listado es una vista de lectura con datos de `usuarios` (JOIN) para no hacer N consultas; se define `SupervisorSummary` en el dominio de `tournament-supervisor` (`userId`, `email`, `name`, `lastName: string | null`, `assignedAt`; el apellido es opcional porque `usuarios.apellido` admite `null`). Se reutiliza la entidad `TournamentSupervisor` existente. Alternativa: devolver solo ids y completar con `UserRepository`; se descartó por costo y porque `UserRepository` no tiene búsqueda por lote.
5. **Otorgar el rol atómicamente**: el trigger `fn_validar_supervisor` exige el rol al insertar en `torneo_supervisores`, así que el orden dentro de la transacción es: `INSERT INTO usuario_roles (usuario_id, rol_id) SELECT $1, id FROM roles WHERE nombre = 'SUPERVISOR' ON CONFLICT DO NOTHING` y después `INSERT INTO torneo_supervisores`. Si el segundo falla, `withTransaction` revierte el primero. Esto vive en el puerto como `add(supervisor)` que ya incluye el otorgamiento (un solo método, `TournamentSupervisorRepository.add`), para no filtrar la transacción a la capa de aplicación. Solo se inyecta `UserRepository.findById` (existe); `TorneosModule` lo registra con `useClass` como ya hace `UsuariosModule`. Riesgo aceptado: el organizador puede convertir en supervisor a cualquier usuario existente, y eso le suma el rol `SUPERVISOR`.
6. **Errores nuevos** en `src/application/tournaments/errors.ts`, todos extienden `TournamentApplicationError`: `SupervisorUserNotFoundError` (404), `SupervisorNotFoundError` (404, el usuario no supervisa ese torneo), `AlreadySupervisorError(scope?: 'este' | 'otro')` (409, una sola clase cuyo mensaje distingue "este torneo" de "otro torneo"), `OrganizerCannotBeSupervisorError` (409). Se agregan al `translate` del filtro. Se generaliza el mensaje de `NotTournamentOrganizerError` a "Solo el organizador del torneo puede realizar esta acción" y se ajusta el test que lo verifique.
7. **HTTP**: `AssignSupervisorDto` con `usuarioId` validado como UUID (mismo estilo que `update-roles.dto.ts`); `supervisor.presenter.ts` mapea a español (`usuarioId`, `torneoId`, `email`, `nombre`, `apellido`, `asignadoEn` ISO). `POST` responde 201 (default de Nest); `DELETE` con `@HttpCode(204)`. Las rutas son de dos o tres segmentos con `:torneoId` primero, sin choque con `invitacion/:token` ni `solicitudes/:id/aceptar`.
8. **Borrado**: `DELETE FROM torneo_supervisores WHERE torneo_id=$1 AND usuario_id=$2`; `rowCount = 0` → `SupervisorNotFoundError`. Sin transacción, es una sola sentencia.

## Risks / Trade-offs

- [Un supervisor que también es participante puede cargarse pronósticos propios] → Documentado como supuesto 4; si se decide prohibirlo, es una regla adicional en `AssignSupervisor` y en `JoinTournament`.
- [Carrera entre el chequeo `findByUserId` y el `add`] → La base es la fuente de verdad (`UNIQUE (usuario_id)`); el repo traduce 23505 al error de dominio y la spec cubre el caso.
- [Quitar un supervisor deja pronósticos cargados por alguien que ya no es supervisor] → Intencional; los pronósticos se conservan. Solo se rechazarían ediciones futuras de ese usuario por el trigger.
- [Un supervisor ve a los demás supervisores del torneo] → Información de bajo riesgo (email y nombre de colegas); si molesta, restringir el listado a `assertIsOrganizer` es un cambio de una línea.
- [Si el usuario pierde luego el rol `SUPERVISOR`, la fila sigue existiendo] → Fuera de alcance: el trigger solo valida en `INSERT`/`UPDATE` de la tabla. El guard de roles igual le corta las rutas. Queda como mejora (limpiar filas al cambiar roles).

## Migration Plan

Sin cambios de esquema ni datos. Los supervisores cargados a mano siguen siendo válidos y aparecen en el listado. Rollback: revertir el código; las filas creadas por la API quedan válidas.

## Ajustes durante la implementación

- **Rol otorgado al asignar**: `TournamentSupervisorRepository.add` ejecuta en una transacción el alta del rol `SUPERVISOR` (`ON CONFLICT DO NOTHING`) y luego la asignación; si la asignación falla (por ejemplo, por el `UNIQUE (usuario_id)`), el rollback deja al usuario sin el rol. Quitar un supervisor no revoca el rol.
- **`Clock` en `AssignSupervisor`**: el caso de uso recibe un `Clock` como cuarto parámetro para fijar `assignedAt`; lo inyecta `TorneosModule`, que ya lo tenía.
- **Carrera por el `UNIQUE`**: cuando la violación de unicidad llega desde el repositorio, este no sabe si el usuario supervisa "este" u "otro" torneo, así que lanza `AlreadySupervisorError` sin `scope` y con mensaje genérico.
- **`apellido` nulo**: el presenter devuelve `apellido: null` cuando el usuario no lo tiene.
- **Mensaje de `NotTournamentOrganizerError`**: se generalizó en este cambio a "Solo el organizador del torneo puede realizar esta acción"; ningún test dependía del texto anterior.
- **Verificación real**: la asignación (con otorgamiento de rol conservando `JUGADOR`), el 409 por organizador, por segunda asignación y por supervisor de otro torneo, el listado, la aceptación de solicitudes por el nuevo supervisor, la baja (204, 404 al repetir, 403 al ex supervisor listar) y la conservación del rol se probaron por HTTP contra una base PostgreSQL local descartable. No se probó la carrera con dos conexiones simultáneas.
