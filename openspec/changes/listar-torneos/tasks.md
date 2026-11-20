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
