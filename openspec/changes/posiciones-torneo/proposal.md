# Propuesta: tabla de posiciones del torneo

## Por qué
Los participantes y el backoffice necesitan ver el ranking con los puntos acumulados por cada jugador. En torneos públicos grandes puede haber miles de inscriptos, así que el ranking tiene que estar paginado y permitir buscar a una persona.

## Qué cambia
- Endpoint nuevo `GET /torneos/:torneoId/posiciones` con los parámetros `page` (default 1, máximo 200), `limit` (default 20, máximo 100) y `busqueda` (de 3 a 100 caracteres; vacía se ignora).
- Puerto nuevo `StandingRepository`, caso de uso `ListStandings` y error `NotAllowedToViewStandingsError` (403).
- Helpers compartidos: `src/torneos/dto/query-helpers.ts` y `src/infrastructure/persistence/sql-like.ts`.
