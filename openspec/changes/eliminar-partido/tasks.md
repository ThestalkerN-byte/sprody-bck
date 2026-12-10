# Tareas

> Decisiones cerradas: d1=C, d2=A, d3=A, d4=A, d5=A, d6=A, d7=A (las recomendaciones de `design.md`).

## Back (`sprody-bck`, rama `feature/eliminar-partido`)
- [x] 1. Dominio: `DeleteMatchCommand`, `DeletableMatchSnapshot`, `DeleteMatchSummary` en `domain/match/fixture.ts`; `deleteMatch(command, guard)` en `FixtureRepository`; puerto `MatchDeletionAudit`.
- [x] 2. Aplicación: `MatchHasPredictionsError` en `errors.ts`; `assertMatchDeletable` y `DeleteMatch` (`delete-match.ts`): 404 → 403 → 409 finalizado → repo con guardia → auditoría.
- [x] 3. Infraestructura: `PgFixtureRepository.deleteMatch` (lock, `FOR UPDATE OF p` acotado al torneo, guardia, `DELETE`, recálculo de `posiciones` solo si había pronósticos); `LogMatchDeletionAudit`.
- [x] 4. HTTP: `DeleteMatchQueryDto` (`borrarPronosticos` con `strictBoolean`), handler `eliminarPartido` (204, `@Roles('ADMIN', 'SUPERVISOR')`, `@Throttle` de escrituras, Swagger), wiring en `TorneosModule`.
- [x] 5. `TournamentErrorFilter`: `MatchHasPredictionsError` → 409 con `motivo` y `pronosticos`; `motivo` en los otros 409 del endpoint (d6).
- [x] 6. Tests unitarios: `DeleteMatch`, `assertMatchDeletable`, filtro y DTO.
- [x] 7. Tests e2e: códigos y cuerpos (204/400/401/403/404/409), query desconocida, throttle declarado.
- [x] 8. Tests pg: borrado simple, ronda vacía, con y sin flag, `primer_pronostico` y consistencia con `LIVE_RANKING_SQL`, jugado, otro torneo, finalizado, concurrencia (pronóstico, resultado, doble borrado) y rollback. (`test/eliminar-partido.pg-spec.ts`; además `DeleteMatch` se sumó a la tabla de escrituras con torneo finalizado de `test/revision-participantes.pg-spec.ts`.)
- [x] 9. `npm run lint`, `npm test`, `npm run test:e2e`, `npm run test:pg` en verde.
- [x] 10. `docs/endpoints-nuevos.md`: fila en la tabla Fixture, nota de la ronda vacía, `motivo` en los 409, "sin migración" en Despliegue.

## Front (`../SprodyFront`, fuera de este cambio del back)
- [ ] 11. Implementar el "Contrato para el front" de `design.md`: `ApiError` + `apiEliminarPartido`, botón en `TorneoDetalle` (y en `FixtureTorneo` para el supervisor si d7 = A), doble confirmación, manejo de errores y refresco del selector de fechas.
- [ ] 12. Probar contra el back local (:3000) los criterios de aceptación del contrato.

## Despliegue
- Sin migración. El front puede salir después del back (endpoint nuevo, no rompe nada).
