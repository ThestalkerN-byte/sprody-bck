# Propuesta: quitar un equipo de un torneo

## Por qué
- Un equipo mal cargado (nombre equivocado, duplicado con otra grafía, equipo que se bajó) no se puede sacar del torneo: solo existen `POST` y `GET /torneos/:torneoId/equipos`.

## Qué cambia
- **Endpoint nuevo:** `DELETE /torneos/:torneoId/equipos/:equipoId` (`equipoId` = id de `torneo_equipos`, el mismo que devuelve el listado). Responde `204` sin cuerpo.
- **Quién:** gestores del torneo (SADMIN, organizador y supervisor de ese torneo), como agregar equipos.
- **Qué se borra:** solo el vínculo `torneo_equipos`. La fila de `equipos` queda porque se reutiliza por nombre en otros torneos.
- **Con partidos:** si el equipo juega algún partido del torneo (local o visitante, jugado o pendiente) responde 409 `{ motivo: "equipo_con_partidos", partidos: N }`. Hay que eliminar o editar esos partidos antes. No hay borrado en cascada: los partidos jugados no se pueden borrar y los pendientes pueden tener pronósticos, que ya tienen su propio flujo de confirmación.
- **Torneo finalizado:** 409 `torneo_finalizado` (pre-chequeo y `lockTournament`).
- **Orden de errores:** 401/403 de guards → 400 pipes → 404 torneo → 403 permiso → 409 estado → 404 equipo → 409 con partidos.
- **Sin migración:** las FK de `partidos` hacia `torneo_equipos` son `ON DELETE RESTRICT`; el chequeo previo bajo lock evita llegar a esa violación.

## Fuera de alcance
- Borrar el equipo global (`equipos`), renombrar equipos, quitar varios a la vez, auditoría (no hay pronósticos ni puntos en juego).

## Impacto
- **Código nuevo:** `RemoveTournamentTeam`, `TeamHasMatchesError`, `FixtureRepository.removeTeam` + `PgFixtureRepository.removeTeam`.
- **Código modificado:** `PartidosController` (`quitarEquipo`), `TournamentErrorFilter` (409 con `motivo` y `partidos`), `TorneosModule`, `docs/endpoints-nuevos.md`.
- **Front (`../SprodyFront`):** botón "Quitar" en la lista de equipos del torneo, con confirmación y el mensaje del 409.
