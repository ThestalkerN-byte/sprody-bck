## ADDED Requirements

### Requirement: Eliminar un partido del fixture
El sistema SHALL exponer `DELETE /torneos/:torneoId/partidos/:partidoId` para los gestores del torneo (SADMIN, organizador y supervisores de ese torneo). Si sale bien responde `204` sin cuerpo y el partido deja de aparecer en el fixture. Toda la operación ocurre en una transacción que toma primero `lockTournament`.

#### Scenario: partido pendiente sin pronósticos
- **WHEN** un gestor elimina un partido pendiente que nadie pronosticó
- **THEN** responde 204, el partido ya no está en `GET /torneos/:torneoId/partidos` y `posiciones` no cambia

#### Scenario: la fecha queda vacía
- **WHEN** se elimina el único partido de una fecha
- **THEN** la fecha sigue existiendo y `meta.jornadas` la lista con `partidos: 0`

#### Scenario: supervisor de otro torneo o jugador
- **WHEN** quien no gestiona ese torneo pide eliminar un partido
- **THEN** responde 403 y no se borra nada, exista o no el partido

#### Scenario: partido de otro torneo
- **WHEN** el `partidoId` pertenece a otro torneo o no existe
- **THEN** responde 404 con el mismo mensaje en los dos casos y no se borra nada

#### Scenario: supervisor de ese torneo
- **WHEN** un supervisor asignado a ese torneo elimina un partido pendiente
- **THEN** responde 204 (mismos permisos que crear y editar partidos)

#### Scenario: identificadores inválidos o query desconocida
- **WHEN** `torneoId` o `partidoId` no son UUID, `borrarPronosticos` no es `true`/`false`, o llega otro parámetro de query
- **THEN** responde 400

#### Scenario: sin sesión
- **WHEN** se llama sin sesión
- **THEN** responde 401

### Requirement: Pronósticos de un partido eliminado
El sistema SHALL rechazar con 409 la eliminación de un partido pendiente con pronósticos salvo que llegue `borrarPronosticos=true`. El 409 trae `motivo: "con_pronosticos"` y `pronosticos` con la cantidad contada bajo el lock. Con el flag, se borran los pronósticos del partido y se recalculan los totales y puestos de `posiciones` en la misma transacción.

#### Scenario: con pronósticos y sin confirmar
- **WHEN** se elimina un partido pendiente con 3 pronósticos sin `borrarPronosticos=true`
- **THEN** responde 409 con `motivo: "con_pronosticos"` y `pronosticos: 3`, y no se borra nada

#### Scenario: con pronósticos y confirmado
- **WHEN** se elimina con `borrarPronosticos=true`
- **THEN** responde 204, los pronósticos del partido ya no existen y `posiciones` coincide con el oráculo en vivo (`test/support/live-ranking.ts`)

#### Scenario: desempate por primer pronóstico
- **WHEN** el primer pronóstico de un jugador en el torneo era de ese partido
- **THEN** su `primer_pronostico` pasa a ser el siguiente más antiguo (o null si no le quedan) y los puestos se recalculan

#### Scenario: un jugador pronostica mientras se elimina
- **WHEN** un pronóstico y la eliminación sin flag llegan a la vez
- **THEN** o el pronóstico se guarda primero y la eliminación responde 409 `con_pronosticos`, o la eliminación se hace primero y el pronóstico responde 404

#### Scenario: un pronóstico entra entre el 409 y la confirmación
- **WHEN** después del 409 `con_pronosticos` entra otro pronóstico y el gestor reintenta con `borrarPronosticos=true`
- **THEN** se borran todos los pronósticos del partido, incluido el nuevo

### Requirement: Partido jugado y torneo finalizado
El sistema SHALL rechazar con 409 la eliminación de un partido jugado (con o sin `borrarPronosticos=true`) y cualquier eliminación en un torneo finalizado, chequeado bajo el lock. El cuerpo trae `motivo: "partido_jugado"` o `motivo: "torneo_finalizado"`.

#### Scenario: partido jugado
- **WHEN** se elimina un partido con resultado cargado, aunque llegue `borrarPronosticos=true`
- **THEN** responde 409 con `motivo: "partido_jugado"` y no cambian el partido, sus pronósticos ni `posiciones`

#### Scenario: resultado cargado mientras se elimina
- **WHEN** la carga del resultado y la eliminación llegan a la vez
- **THEN** o se carga el resultado y la eliminación responde 409, o se elimina el partido y la carga responde 404; nunca quedan puntos de un partido que no existe

#### Scenario: torneo finalizado
- **WHEN** se elimina un partido de un torneo finalizado
- **THEN** responde 409 con `motivo: "torneo_finalizado"`. El `motivo` lo lleva todo 409 de torneo finalizado de la API, no solo este endpoint

#### Scenario: eliminar el último pendiente
- **WHEN** se elimina el único partido pendiente de un torneo
- **THEN** el torneo se puede finalizar

### Requirement: Auditoría de la eliminación
El sistema SHALL registrar cada eliminación exitosa en un log estructurado `partido_eliminado` con torneo, partido, fecha, equipos, estado, pronósticos borrados, posiciones actualizadas, quién lo hizo y cuándo. No incluye emails ni marcadores de pronósticos.

#### Scenario: eliminación rechazada
- **WHEN** la eliminación responde 4xx
- **THEN** no se registra el evento

#### Scenario: falla el log
- **WHEN** la baja ya se hizo y el registro de auditoría falla
- **THEN** la respuesta sigue siendo 204 (la auditoría es best effort y no revierte la baja)
