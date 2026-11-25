## 1. Dominio
- [x] 1.1 `src/domain/shared/pagination.ts` (PageRequest, Page, totalPages, offsetOf)
- [x] 1.2 `TournamentSearchCriteria` y `TournamentCard` en `src/domain/tournament/tournament-search.ts`
- [x] 1.3 `descripcion` en entidad, interfaz y mapper; `search` en `TournamentRepository`

## 2. Aplicación
- [x] 2.1 `ListTournaments` con reglas de Explorar / soloMisTorneos / todos
- [x] 2.2 `NotAllowedToListAllTournamentsError` (403) en errores y filtro
- [x] 2.3 `descripcion` en alta y edición (máximo 500)

## 3. Persistencia
- [x] 3.1 `PgTournamentRepository.search` (count + página, ILIKE escapado, EXISTS, orden estable)
- [x] 3.2 `descripcion` en INSERT/UPDATE/SELECT
- [x] 3.3 `schema.sql` (columna, pg_trgm, índices) y migración

## 4. HTTP
- [x] 4.1 `@OptionalAuth()` y refactor de `JwtAuthGuard`
- [x] 4.2 `ListTournamentsQueryDto`, response DTOs y presenter paginado
- [x] 4.3 `GET /torneos` en el controller y wiring en `TorneosModule`

## 5. Tests
- [x] 5.1 DTO, caso de uso, repo, presenter, guard, controller y e2e

## 6. Ajustes por revisión de seguridad
- [x] 6.1 Tarjeta reducida para privados de no miembros; `todos=true` devuelve completo (test que lo compara con Explorar)
- [x] 6.2 `search` devuelve la proyección `TournamentCard` (sin entidad ni token) en una sola consulta con `count(*) OVER()`
- [x] 6.3 `findById`/`findByInvitationToken` con SQL literal (sin `${column}`)
- [x] 6.4 `page` máx. 200, `busqueda` mín. 3, throttler 60/min, `statement_timeout` configurable
- [x] 6.5 `nombre`/`descripcion` sin caracteres de control ni bidi; descripción vacía → null
- [x] 6.6 Usuario con cambio de contraseña pendiente = anónimo en `@OptionalAuth`
- [x] 6.7 Sin `actor!`; reglas de lint propias (`lint/sprody-plugin.mjs`) y `npm run lint` usando `oxlint.json`
- [x] 6.8 `@MaxLength` en contraseñas y token de recuperación
- [ ] 6.9 Decidir si el listado de supervisores debe exponer el email (`TODO(decision)` en `supervisor.presenter.ts`)

