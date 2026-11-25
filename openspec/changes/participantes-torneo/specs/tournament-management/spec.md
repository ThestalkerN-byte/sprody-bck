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

### Requirement: La baja es una expulsión

La baja de un participante hecha por el organizador o un SADMIN SHALL quedar registrada como expulsión, y esa persona SHALL NOT poder volver a unirse al torneo.

#### Scenario: Expulsado intenta volver
- **GIVEN** un jugador dado de baja por el organizador
- **WHEN** intenta unirse de nuevo, pedir el ingreso o se acepta una solicitud suya
- **THEN** la respuesta es 409 y no vuelve a participar

#### Scenario: Abandono propio
- **GIVEN** un jugador que abandonó el torneo por su cuenta antes del primer partido jugado
- **WHEN** vuelve a unirse
- **THEN** ingresa normalmente

### Requirement: Finalizar cierra todas las escrituras

Con el torneo finalizado, toda escritura sobre él SHALL responder 409, incluidas asignar o quitar supervisores, generar el link de invitación y crear o resolver solicitudes. Al finalizar, las solicitudes pendientes SHALL quedar rechazadas.

#### Scenario: Solicitudes pendientes al finalizar
- **GIVEN** un torneo privado con solicitudes pendientes y sin partidos pendientes
- **WHEN** el organizador lo finaliza
- **THEN** todas las solicitudes pendientes quedan rechazadas, resueltas por el organizador
