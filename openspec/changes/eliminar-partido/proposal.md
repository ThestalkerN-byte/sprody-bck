# Propuesta: eliminar un partido del fixture

## Por qué
- Hoy un partido mal cargado (equipos equivocados, fecha duplicada, partido suspendido que no se va a jugar) no se puede sacar del fixture.
- `PATCH /torneos/:torneoId/partidos/:partidoId` solo edita partidos **pendientes y sin pronósticos**. En cuanto un jugador pronostica, el gestor queda trabado: no puede corregirlo ni quitarlo.
- Un partido pendiente que no se va a jugar impide finalizar el torneo (`PATCH /torneos/:torneoId/finalizar` exige que no queden pendientes, 409).

## Qué cambia
- **Endpoint nuevo:** `DELETE /torneos/:torneoId/partidos/:partidoId`, con query opcional `borrarPronosticos=true|false`. Responde `204` sin cuerpo.
- **Quién:** los gestores del torneo (SADMIN, organizador y supervisor **de ese torneo**), igual que crear y editar partidos y cargar resultados (ver d3).
- **Qué se puede borrar** (ver d1 y d2):
  - partido **pendiente sin pronósticos**: se borra directamente;
  - partido **pendiente con pronósticos**: solo con `borrarPronosticos=true`. Sin el flag responde 409 con la cantidad (`pronosticos: N`) para que el front pida una segunda confirmación. Con el flag se borran sus pronósticos (FK `ON DELETE CASCADE`) y se recalcula `posiciones` (el `primer_pronostico`, que desempata, puede cambiar);
  - partido **jugado**: 409. No hay forma de "despuntuar" desde la API (igual que D7 de pronósticos: no hay revertir resultado).
- **Torneo finalizado:** 409 (lo garantiza `lockTournament`).
- **La fecha (ronda) no se borra** aunque quede vacía: las rondas son fijas (1..`cantidad_rondas`, se generan al crear el torneo). El fixture la sigue listando en `meta.jornadas` con `partidos: 0`.
- **Auditoría:** log estructurado `partido_eliminado` (quién, cuándo, qué partido, cuántos pronósticos se borraron), con el mismo patrón que `LogUserSearchAudit` (ver d4).
- **Sin migración:** `pronosticos.partido_id` ya es `ON DELETE CASCADE`, no hay otras FK hacia `partidos` y ningún trigger corre en `DELETE` de `partidos` ni `pronosticos`.

## Fuera de alcance
- Borrar un partido jugado (d2) o revertir un resultado.
- Borrar equipos o rondas.
- Borrar varios partidos a la vez.
- Papelera / restaurar un partido borrado.

## Impacto
- **Código nuevo:** caso de uso `DeleteMatch`, guardia `assertMatchDeletable`, error `MatchHasPredictionsError`, puerto `MatchDeletionAudit` + `LogMatchDeletionAudit`, DTO de query `DeleteMatchQueryDto`, método `FixtureRepository.deleteMatch` y su implementación en `PgFixtureRepository`.
- **Código modificado:** `PartidosController` (handler nuevo), `TournamentErrorFilter` (409 con `motivo` y `pronosticos`), `TorneosModule` (wiring), `docs/endpoints-nuevos.md`.
- **Consecuencias en otras reglas** (no cambian, pero conviene saberlas):
  - borrar el último pendiente habilita `finalizar`;
  - borrar un partido no destraba D8 (premios/plantilla con partidos jugados), porque los jugados no se pueden borrar.
- **Front (`../SprodyFront`):** botón "Eliminar" en el fixture con doble confirmación cuando hay pronósticos. Contrato en `design.md` → "Contrato para el front". Puede desplegarse después del back: el endpoint es nuevo y no rompe nada.
