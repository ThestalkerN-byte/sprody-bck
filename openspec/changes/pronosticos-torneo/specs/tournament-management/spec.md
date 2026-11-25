## ADDED Requirements

### Requirement: Fixture por jornada
El sistema SHALL exponer `GET /torneos/:torneoId/partidos?jornada=N`. La respuesta trae todos los partidos de esa jornada, y en `meta.jornadas` el resumen de todas, con la misma visibilidad que las posiciones.

#### Scenario: jornada por defecto
- **WHEN** se pide el fixture sin `jornada`
- **THEN** devuelve la primera jornada con partidos pendientes

#### Scenario: torneo privado sin acceso
- **WHEN** un anónimo pide el fixture de un torneo privado
- **THEN** responde 403

### Requirement: Pronóstico dentro del plazo
El sistema SHALL aceptar el pronóstico de un participante solo si el partido está pendiente y la hora de la base es anterior al cierre. El cierre es lo primero entre el inicio del partido y la fecha límite del torneo.

#### Scenario: partido ya empezado
- **WHEN** un jugador pronostica un partido cuya fecha ya pasó
- **THEN** responde 409

#### Scenario: partido de otro torneo
- **WHEN** se envía un `partidoId` que pertenece a otro torneo
- **THEN** responde 404, igual que si el partido no existiera

#### Scenario: edición
- **WHEN** el jugador edita su pronóstico
- **THEN** la fecha de creación no cambia

### Requirement: Carga masiva todo o nada
El sistema SHALL guardar hasta 50 pronósticos en una operación solo si todos son válidos.

#### Scenario: un partido cerrado
- **WHEN** uno de los pronósticos es de un partido cerrado
- **THEN** responde 409 con `detalles` y no se guarda ninguno

### Requirement: Carga de resultado transaccional
El sistema SHALL, en una sola transacción, marcar el partido como jugado, guardar quién cargó el resultado y cuándo, puntuar cada pronóstico con las reglas del torneo y recalcular la tabla de posiciones.

#### Scenario: corrección
- **WHEN** se vuelve a cargar el resultado con otro marcador
- **THEN** los puntos y los puestos se recalculan completos

#### Scenario: antes del inicio
- **WHEN** se carga el resultado de un partido que todavía no empezó
- **THEN** responde 409

#### Scenario: concurrencia con un pronóstico
- **WHEN** un pronóstico y la carga del resultado llegan a la vez
- **THEN** el pronóstico queda puntuado, o es rechazado por cerrado; nunca queda guardado sin puntuar

### Requirement: Premios fijos con partidos jugados
El sistema SHALL rechazar con 409 el cambio de `puestosConPremio` si el torneo tiene algún partido jugado.

## MODIFIED Requirements

### Requirement: Tabla de posiciones paginada
El ranking SHALL leerse de la tabla `posiciones`, que escribe la carga de resultados, con el mismo orden, el mismo desempate y la misma respuesta que la versión que calculaba en vivo.
