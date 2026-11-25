# Pendientes

## Resuelto el 2026-11-25: la tabla `posiciones` ya se escribe

- La carga de resultados (`PATCH /torneos/:torneoId/partidos/:partidoId/resultado`) hace todo en una transacción: puntúa cada pronóstico (`pronosticos.puntos_obtenidos`) con la regla de `src/domain/prediction/scoring.ts` y recalcula `posiciones` (puntos, aciertos, aciertos de ganador, evaluados, puesto y recibe_premio).
- `GET /torneos/:torneoId/posiciones` ahora lee de `posiciones` ordenando por `puesto`, con el índice `(torneo_id, puesto)`. El ranking en vivo de la v1 quedó como oráculo de test, en `test/support/live-ranking.ts`, y `test/posiciones-consistencia.pg-spec.ts` prueba que dan lo mismo.
- **Corrección al registro anterior:** `GET /torneos/:torneoId/partidos` no existía, aunque acá decía lo contrario. Ahora está implementado, junto con el resto del fixture (equipos y partidos).
- **Para bases existentes:** correr `database/migrations/2026-11-25-pronosticos.sql`. Es idempotente, agrega las columnas y completa `puntos_obtenidos` y `posiciones` de lo que ya haya.
- **Referencia:** `openspec/changes/pronosticos-torneo/`.

## Pendientes que quedan

- **Auditoría de bajas** (D6 de participantes): la baja hecha por el organizador o SADMIN queda en `torneo_expulsiones` (quién y cuándo), pero el abandono propio no deja registro y no hay historial de readmisiones.
- **Readmitir a un expulsado:** no hay endpoint. Hoy se hace borrando su fila de `torneo_expulsiones` a mano.
- **Borrar un torneo con partidos falla:** `torneo_equipos` -> `partidos` es `ON DELETE RESTRICT` y el `CASCADE` desde `torneos` no garantiza el orden. Hoy no hay endpoint de borrado; si se agrega, hay que borrar primero los partidos.
- **Quitar el rol JUGADOR a un participante con pronósticos** bloquea la carga de resultados de sus partidos: el trigger de `pronosticos` rechaza actualizar sus puntos y toda la carga se revierte. Hay que decidir si el trigger valida solo en `INSERT`, o si se impide quitar el rol mientras participe.
- **Ver los pronósticos de otros después del cierre** (opcional en el spec): no se implementó. Hoy ningún endpoint devuelve pronósticos ajenos.

## Resuelto el 2026-11-25: participantes, bajas y cierre del torneo

- `GET /torneos/:torneoId/participantes` (solo gestores, con email), `DELETE .../participantes/:usuarioId` (organizador o SADMIN), `DELETE .../participantes/me` (abandono antes del primer partido jugado) y `PATCH /torneos/:torneoId/finalizar`.
- La baja toma `lockTournament` y llama a `recalcPlaces` en la misma transacción: puestos y premios de los demás quedan al día.
- **Email en `supervisor.presenter.ts`:** decidido. Se devuelve, igual que en el listado de participantes, porque solo lo usan endpoints de gestores.
- **Para bases existentes:** correr `database/migrations/2026-11-25-participantes.sql` (columna `torneos.estado` e índice del listado).
- **Referencia:** `openspec/changes/participantes-torneo/`.
