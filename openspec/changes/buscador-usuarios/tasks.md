# Tareas

- [x] 1. Dominio: puerto `UserSearchRepository` y tipos.
- [x] 2. Aplicación: `SearchUsers` con modo por rol, recorte de `limit` y `hasMore`.
- [x] 3. Infraestructura: `PgUserSearchRepository` y `prefixPattern`.
- [x] 4. HTTP: `SearchUsersQueryDto`, presenter de administración, DTO de respuesta, Swagger, `@Roles('ADMIN')`, `@Throttle` y `@ApiErrors(400,401,403,429)`.
- [x] 5. `query-helpers.ts` movido a `src/infrastructure/http/`.
- [x] 6. Base de datos: índices trigram en `schema.sql` y migración idempotente.
- [x] 7. Tests: DTO, caso de uso, presenter, `sql-like`, repositorio, controller, módulo, e2e (401/403/400/429, modos, flujo búsqueda → asignar supervisor) y pg (relevancia, escape, modo restringido, autoexclusión, inactivos, `limit`, migración repetida).
- [x] 8. Documentación: `docs/endpoints-nuevos.md`.
- [ ] 9. Front: buscador con debounce de ~300 ms; asignar supervisor con el `id` elegido.
