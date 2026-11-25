# Pendientes

## Resuelto el 2026-11-25: la tabla `posiciones` ya se escribe

- La carga de resultados (`PATCH /torneos/:torneoId/partidos/:partidoId/resultado`) hace todo en una transacción: puntúa cada pronóstico (`pronosticos.puntos_obtenidos`) con la regla de `src/domain/prediction/scoring.ts` y recalcula `posiciones` (puntos, aciertos, aciertos de ganador, evaluados, puesto y recibe_premio).
- `GET /torneos/:torneoId/posiciones` ahora lee de `posiciones` ordenando por `puesto`, con el índice `(torneo_id, puesto)`. El ranking en vivo de la v1 quedó como oráculo de test, en `test/support/live-ranking.ts`, y `test/posiciones-consistencia.pg-spec.ts` prueba que dan lo mismo.
- **Corrección al registro anterior:** `GET /torneos/:torneoId/partidos` no existía, aunque acá decía lo contrario. Ahora está implementado, junto con el resto del fixture (equipos y partidos).
- **Para bases existentes:** correr `database/migrations/2026-11-25-pronosticos.sql`. Es idempotente, agrega las columnas y completa `puntos_obtenidos` y `posiciones` de lo que ya haya.
- **Referencia:** `openspec/changes/pronosticos-torneo/`.

## Pendientes que quedan

- **Baja de participantes** (petición 3): el trigger borra la fila de `posiciones` de quien sale, pero nadie recalcula los puestos de los demás. El endpoint de baja tiene que tomar `lockTournament` y llamar a `recalcPlaces` (`src/infrastructure/persistence/standings-writer.ts`) en la misma transacción. Lo que ya está resuelto:
  - el ranking y `recalcPlaces` solo cuentan a los participantes actuales;
  - al reingresar, `syncParticipantStanding` vuelve a puntuar sus pronósticos de partidos jugados, porque las correcciones hechas mientras no participaba no lo puntuaron.
- **Borrar un torneo con partidos falla:** `torneo_equipos` -> `partidos` es `ON DELETE RESTRICT` y el `CASCADE` desde `torneos` no garantiza el orden. Hoy no hay endpoint de borrado; si se agrega, hay que borrar primero los partidos.
- **Quitar el rol JUGADOR a un participante con pronósticos** bloquea la carga de resultados de sus partidos: el trigger de `pronosticos` rechaza actualizar sus puntos y toda la carga se revierte. Hay que decidir si el trigger valida solo en `INSERT`, o si se impide quitar el rol mientras participe.
- **Ver los pronósticos de otros después del cierre** (opcional en el spec): no se implementó. Hoy ningún endpoint devuelve pronósticos ajenos.

## Decisión pendiente: email en `supervisor.presenter.ts`

Ver `TODO(decision)` en `src/torneos/supervisor.presenter.ts`.
