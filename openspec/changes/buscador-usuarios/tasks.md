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

## Ajustes de la revisión de seguridad
- [x] Límite de pedidos por usuario en toda la API (`UserThrottlerGuard` global en `AuthModule`, por IP sin sesión).
- [x] Cupo diario de 300 búsquedas por usuario en `GET /usuarios` (`@CupoDiario`).
- [x] Auditoría por log de las búsquedas de ADMIN, sin el texto buscado (`UserSearchAudit`).
- [x] Modo restringido: SQL sin roles ni supervisión, email solo si coincide exacto; tipo de fila propio.
- [x] Swagger: ADMIN no puede buscar solo por apellido; límites por usuario.
- [x] Lint: `like-requires-escape`; `no-local-throttler-guard` también para `UserThrottlerGuard`.
- [x] Tests: e2e (prefijo sin emails, cupos por usuario, mismo usuario con dos IPs, cupo diario), pg (fila restringida sin datos de más).
