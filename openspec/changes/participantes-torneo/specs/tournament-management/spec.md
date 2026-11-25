## ADDED Requirements

### Requirement: Participantes confirmados
El sistema SHALL exponer `GET /torneos/:torneoId/participantes`, paginado y del ingreso más reciente al más viejo, solo para SADMIN, el organizador o un supervisor del torneo.

#### Scenario: un participante pide el listado
- **WHEN** un jugador que no gestiona el torneo pide el listado
- **THEN** responde 403

#### Scenario: búsqueda por parte del email
- **WHEN** el organizador busca `ana@`
- **THEN** devuelve los participantes cuyo email contiene ese texto

### Requirement: Baja de participantes
El sistema SHALL permitir al organizador o a SADMIN dar de baja a un participante, recalculando puestos y premios de los demás en la misma transacción.

#### Scenario: baja del primero
- **WHEN** se da de baja al participante en el puesto 1
- **THEN** el segundo pasa al puesto 1 y, si corresponde, recibe el premio

#### Scenario: baja del organizador
- **WHEN** se intenta dar de baja al organizador
- **THEN** responde 409

### Requirement: Abandono propio
El sistema SHALL permitir a un participante abandonar el torneo solo antes del primer partido jugado.

#### Scenario: torneo empezado
- **WHEN** un jugador intenta abandonar un torneo con un partido jugado
- **THEN** responde 409

### Requirement: Torneo finalizado
El sistema SHALL permitir al organizador o a SADMIN finalizar un torneo sin partidos pendientes. Un torneo finalizado SHALL rechazar con 409 altas, solicitudes, bajas, pronósticos, resultados, cambios de fixture y ediciones.

#### Scenario: partidos pendientes
- **WHEN** se intenta finalizar un torneo con un partido pendiente
- **THEN** responde 409

#### Scenario: escritura en un torneo finalizado
- **WHEN** alguien carga un resultado en un torneo finalizado
- **THEN** responde 409
