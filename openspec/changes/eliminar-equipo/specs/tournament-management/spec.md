## ADDED Requirements

### Requirement: Quitar un equipo del torneo
El sistema SHALL exponer `DELETE /torneos/:torneoId/equipos/:equipoId` para los gestores del torneo (SADMIN, organizador y supervisores de ese torneo). Si sale bien responde `204` sin cuerpo y el equipo deja de aparecer en `GET /torneos/:torneoId/equipos`. La operación ocurre en una transacción que toma primero `lockTournament`.

#### Scenario: equipo sin partidos
- **WHEN** un gestor quita un equipo que no juega ningún partido del torneo
- **THEN** responde 204, se borra la fila de `torneo_equipos` y la de `equipos` se conserva

#### Scenario: equipo con partidos
- **WHEN** el equipo es local o visitante en algún partido del torneo
- **THEN** responde 409 con `motivo: "equipo_con_partidos"` y `partidos` (la cantidad) y no se borra nada

#### Scenario: equipo de otro torneo
- **WHEN** el `equipoId` no pertenece al torneo o no existe
- **THEN** responde 404 con el mismo mensaje en los dos casos

#### Scenario: quien no gestiona
- **WHEN** un jugador o un supervisor de otro torneo pide quitar un equipo
- **THEN** responde 403 sin revelar el estado del torneo ni del equipo

#### Scenario: torneo finalizado
- **WHEN** un gestor quita un equipo de un torneo finalizado
- **THEN** responde 409 con `motivo: "torneo_finalizado"`
