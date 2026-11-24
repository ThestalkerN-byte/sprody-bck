# Pendientes

## IMPORTANTE: la tabla `posiciones` no se actualiza

- **Estado:** la tabla `posiciones` existe en `database/schema.sql`, pero ningún flujo la escribe.
- **Falta:** el flujo de "cargar resultado de partido", que tendría que:
  1. Calcular `pronosticos.puntos_obtenidos`.
  2. Recalcular `posiciones` (puntos, aciertos, puesto, recibe_premio) en la misma transacción.
- **Impacto hoy:** `GET /torneos/:torneoId/posiciones` (v1) calcula el ranking en cada pedido a partir de `pronosticos.puntos_obtenidos`. Eso funciona solo si alguien completa `puntos_obtenidos`, y hoy tampoco existe ningún endpoint que cargue resultados ni pronósticos.
- **Referencia:** `openspec/changes/posiciones-torneo/design.md`.
- **Al implementarlo:** pasar `StandingRepository` a leer de `posiciones` ordenando por `puesto`, con un índice sobre `(torneo_id, puesto)`.
- **Revisado el 2026-11-23:** ninguno de los endpoints implementados ni de los 6 pedidos (torneos, posiciones, participantes, solicitudes, partidos, usuarios) carga resultados. `GET /torneos/:torneoId/partidos` solo lee.

## Decisión pendiente: email en `supervisor.presenter.ts`

Ver `TODO(decision)` en `src/torneos/supervisor.presenter.ts`.
