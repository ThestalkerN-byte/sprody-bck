# Propuesta: fixture, pronósticos y carga de resultados

## Por qué
Ningún flujo escribía pronósticos, `pronosticos.puntos_obtenidos` ni la tabla `posiciones` (ver `PENDIENTES.md`), y tampoco había forma de crear equipos ni partidos. Por eso el ranking siempre daba 0.

## Qué cambia
- **Fase 0, fixture:**
  - `POST` y `GET /torneos/:torneoId/equipos`
  - `POST /torneos/:torneoId/rondas/:numero/partidos`
  - `PATCH /torneos/:torneoId/partidos/:partidoId`
  - `GET /torneos/:torneoId/partidos?jornada=`, paginado por jornada; resuelve la petición 5.
- **Pronósticos:**
  - `PUT /torneos/:torneoId/partidos/:partidoId/pronostico`
  - `PUT /torneos/:torneoId/pronosticos` (varios, todo o nada)
  - `GET /torneos/:torneoId/pronosticos/mios?jornada=`
- **Resultados:** `PATCH /torneos/:torneoId/partidos/:partidoId/resultado`. En una transacción marca el partido como jugado, guarda la auditoría, puntúa los pronósticos y recalcula `posiciones`.
- **Ranking:** `GET /torneos/:torneoId/posiciones` pasa a leer de `posiciones`. El contrato de la respuesta no cambia.
- **Esquema:**
  - `partidos.resultado_cargado_por` y `partidos.resultado_cargado_en`
  - `posiciones.aciertos_ganador`, `posiciones.pronosticos_evaluados` y `posiciones.primer_pronostico`
  - índice `posiciones (torneo_id, puesto)`
  - migración `database/migrations/2026-11-25-pronosticos.sql`
- **Reglas que cambian:**
  - Al sumarse un participante, también al aceptar su solicitud, se crea su fila de `posiciones`.
  - Con partidos jugados no se pueden cambiar los puestos con premio.

## Impacto
- **Código nuevo:**
  - `PartidosController`
  - casos de uso en `src/application/tournaments/`
  - puertos `FixtureRepository`, `PredictionRepository` y `MatchResultRepository`
  - dominio `scoring.ts`, `prediction-window.ts` y `fixture.ts`
- **Código modificado:**
  - el alta de participantes y la aceptación de solicitudes ahora son transaccionales, con el lock del torneo;
  - `UpdateTournament` y `PgTournamentRepository.update` aplican D8.
