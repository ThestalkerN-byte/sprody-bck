# Pendientes

## IMPORTANTE: la tabla `posiciones` no se actualiza

- **Estado:** la tabla `posiciones` existe en `database/schema.sql`, pero ningún flujo la escribe.
- **Falta:** el flujo de "cargar resultado de partido", que tendría que:
  1. Calcular `pronosticos.puntos_obtenidos`.
  2. Recalcular `posiciones` (puntos, aciertos, puesto, recibe_premio) en la misma transacción.
- **Impacto hoy:** `GET /torneos/:torneoId/posiciones` (v1) ya **no** depende de `puntos_obtenidos`: calcula los puntos en vivo desde los marcadores de los partidos `jugado` y `torneo_reglas_puntuacion`. Sigue pendiente escribir `posiciones` y `pronosticos.puntos_obtenidos`, y no existe ningún endpoint que cargue resultados ni pronósticos, así que sin datos cargados a mano el ranking da 0.
- **Referencia:** `openspec/changes/posiciones-torneo/design.md`.
- **Al implementarlo:** pasar `StandingRepository` a leer de `posiciones` ordenando por `puesto`, con un índice sobre `(torneo_id, puesto)`.
- **Revisado el 2026-11-23:** ninguno de los endpoints implementados ni de los 6 pedidos (torneos, posiciones, participantes, solicitudes, partidos, usuarios) carga resultados. `GET /torneos/:torneoId/partidos` solo lee.

## Decisión pendiente: email en `supervisor.presenter.ts`

Ver `TODO(decision)` en `src/torneos/supervisor.presenter.ts`.
