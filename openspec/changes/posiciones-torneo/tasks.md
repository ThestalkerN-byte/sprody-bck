# Tareas

- [x] 1. Helpers compartidos (`query-helpers.ts`, `sql-like.ts`).
- [x] 2. Dominio: `standing-ranking.ts` y el puerto `standing.repository.ts`.
- [x] 3. Aplicación: `ListStandings`, `canManage` y `NotAllowedToViewStandingsError`.
- [x] 4. Infraestructura: `PgStandingRepository` (consulta literal y parametrizada).
- [x] 5. HTTP: DTO, response DTO, presenter, controller, filtro de errores y módulo.
- [x] 6. Tests: DTO, caso de uso, repositorio, presenter, controller y e2e.
- [ ] 7. Prueba de carga con datos semilla de unos 5.000 participantes.
- [x] 8. Pasar a la tabla `posiciones` cuando exista la carga de resultados: hecho en `openspec/changes/pronosticos-torneo`.
- [x] 9. Puntos calculados en vivo desde marcadores y `torneo_reglas_puntuacion`.
- [x] 10. `TRUST_PROXY` validado al arrancar (`true` rechazado).
- [x] 11. Count barato para página fuera de rango sin búsqueda.
- [x] 12. Test de integración contra Postgres (`npm run test:pg`, requiere `TEST_DATABASE_URL`).
