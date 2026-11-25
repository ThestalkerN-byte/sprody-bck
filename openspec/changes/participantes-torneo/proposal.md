# Participantes confirmados, bajas y cierre del torneo

## Por qué
El backoffice necesita ver quién forma parte de un torneo y poder dar de baja a un participante (petición 3). La baja tiene que recalcular los puestos y premios de los demás, que hasta ahora quedaban desactualizados. Además hacía falta una forma de cerrar un torneo, para que nada lo cambie después de repartir premios.

## Qué cambia
- `GET /torneos/:torneoId/participantes`: listado paginado para gestores, con email y búsqueda por subcadena.
- `DELETE /torneos/:torneoId/participantes/:usuarioId`: baja por el organizador o SADMIN.
- `DELETE /torneos/:torneoId/participantes/me`: abandono propio, solo antes del primer partido jugado.
- `PATCH /torneos/:torneoId/finalizar`: cierre definitivo del torneo.
- Columna `torneos.estado` (`activo` / `finalizado`), expuesta como `estado` en las respuestas de torneo.
- Se resuelve la decisión pendiente del email en el listado de supervisores: se devuelve, porque es solo para gestores.

## Impacto
- Migración `database/migrations/2026-11-25-participantes.sql`.
- Todas las escrituras de un torneo finalizado responden 409.
