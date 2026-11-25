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

## Pendiente
- [ ] 16. Baja de participantes con recálculo de puestos (petición 3).
- [ ] 17. Opcional: ver los pronósticos de otros después del cierre.
