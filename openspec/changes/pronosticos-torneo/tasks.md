# Tareas

## Fase 0: fixture
- [x] 1. Dominio: `fixture.ts` (jornada por defecto), `prediction-window.ts` y el puerto `FixtureRepository`.
- [x] 2. Casos de uso: `AddTournamentTeam`, `ListTournamentTeams`, `CreateMatch`, `UpdateMatch` y `ListMatches`. La visibilidad se comparte en `tournamentViewAccess`.
- [x] 3. `PgFixtureRepository`, con el lock del torneo y las consultas acotadas al torneo.
- [x] 4. `PartidosController`: DTOs, presenter, Swagger y throttle.
- [x] 5. Tests: unitarios, e2e y pg.

## Fase 1: pronósticos y resultados
- [x] 6. Dominio: `scoring.ts`, puertos `PredictionRepository` y `MatchResultRepository`.
- [x] 7. Casos de uso: `UpsertPrediction`, `UpsertPredictionsBulk`, `ListMyPredictions` y `RecordMatchResult`, con las guardias de plazo y de D5.
- [x] 8. Infraestructura: `PgPredictionRepository`, `PgMatchResultRepository` y `standings-writer.ts` (totales, puestos y primer pronóstico).
- [x] 9. D11: fila de posiciones al sumarse un participante, en el alta directa y al aceptar una solicitud.
- [x] 10. D8: premios bloqueados con partidos jugados, en el caso de uso y en el repositorio.
- [x] 11. Esquema y migración idempotente, verificada dos veces sobre el esquema anterior con backfill.
- [x] 12. Tests: unitarios, e2e y pg, incluidos concurrencia y rollback.

## Fase 2: ranking desde `posiciones`
- [x] 13. Oráculo en vivo (`test/support/live-ranking.ts`) y test de consistencia.
- [x] 14. `PgStandingRepository` lee de `posiciones`. Se quitó el SQL en vivo de producción.
- [x] 15. `PENDIENTES.md` y el design de posiciones actualizados.

## Fase 3: revisión de seguridad
- [x] 18. `ThrottlerGuard` global (`APP_GUARD`, 120 por minuto) y límites estrictos en auth: login 10, registro 5, refresh 30, recupero y cambio de contraseña 5. Reglas de lint `route-requires-throttle` y `no-local-throttler-guard`.
- [x] 19. El primer pronóstico solo recalcula puestos si el torneo ya tiene partidos jugados.
- [x] 20. Un partido sin fecha solo admite resultado cuando venció la fecha límite del torneo (409).
- [x] 21. Ex participantes: el ranking y `recalcPlaces` cuentan solo a los participantes actuales, y al reingresar se vuelven a puntuar sus pronósticos.
- [x] 22. Migración: FK con `NOT VALID` + `VALIDATE`, `LOCK TABLE torneos IN EXCLUSIVE MODE` antes de los backfills, y correrla con la API detenida.
- [x] 23. Tests pg: 200 primeros pronósticos en paralelo, baja/corrección/reingreso, migración dos veces y búsqueda por email de quien no gestiona el torneo.

## Pendiente
- [ ] 16. Baja de participantes con recálculo de puestos (petición 3).
- [ ] 17. Opcional: ver los pronósticos de otros después del cierre.
