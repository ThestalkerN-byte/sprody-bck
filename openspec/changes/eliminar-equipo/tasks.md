# Tareas

## Back (`sprody-bck`, rama `feature/eliminar-equipo`)
- [x] 1. Aplicación: `TeamHasMatchesError` (`motivo: equipo_con_partidos`) y `RemoveTournamentTeam`: 404 → 403 → 409 finalizado → repo.
- [x] 2. Dominio/infra: `FixtureRepository.removeTeam`; `PgFixtureRepository.removeTeam` (lock, vínculo acotado al torneo con `FOR UPDATE`, conteo de partidos, `DELETE FROM torneo_equipos`).
- [x] 3. HTTP: handler `quitarEquipo` (204, `@Roles('ADMIN', 'SUPERVISOR')`, throttle de escrituras, Swagger) y wiring en `TorneosModule`.
- [x] 4. `TournamentErrorFilter`: 409 con `motivo` y `partidos`.
- [x] 5. Tests unitarios (caso de uso, repo, filtro) y e2e.
- [x] 6. `docs/endpoints-nuevos.md`.

## Front (`SprodyFront`)
- [x] 7. `eliminarEquipo` en `src/lib/api.ts` y botón "Quitar" con confirmación en la gestión de equipos.
