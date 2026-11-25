# Tareas

- [x] 1. Dominio: puerto `JoinRequestListingRepository`; se quita `JoinRequestRepository.listByTournament`.
- [x] 2. Aplicación: `ListJoinRequests` paginado, con estado y búsqueda.
- [x] 3. Infraestructura: `PgJoinRequestListingRepository` con total y página fuera de rango.
- [x] 4. HTTP: `ListJoinRequestsQueryDto`, presenter de administración, DTOs de respuesta, Swagger, `@Throttle` y `@ApiErrors(400,401,403,404,429)`.
- [x] 5. Base de datos: índice en `schema.sql` y migración idempotente.
- [x] 6. Tests: DTO, presenter, repositorio, caso de uso, controller, módulo, e2e y pg (FIFO con desempate, filtro, total, fuera de rango, búsqueda escapada, aislamiento por torneo, migración repetida).
- [x] 7. Documentación: `docs/endpoints-nuevos.md` con el cambio que rompe compatibilidad.
- [ ] 8. Front: leer `res.data` y paginar con `meta`.
