# tournament-supervisors Specification

## Purpose
Permite al organizador de un torneo (y al SADMIN) asignar, quitar y listar los supervisores de ese torneo, de modo que los supervisores puedan gestionar solicitudes de ingreso sin cargarse a mano en la base.

## Requirements

### Requirement: Asignar un supervisor a un torneo
El sistema SHALL exponer `POST /torneos/:torneoId/supervisores` con body `{ "usuarioId": "<uuid>" }` que crea la asignación del usuario como supervisor del torneo y responde 201 con `usuarioId`, `torneoId`, `email`, `nombre`, `apellido` y `asignadoEn`. Si el usuario no tiene el rol `SUPERVISOR`, el sistema SHALL otorgárselo como parte de la misma operación, conservando sus demás roles; la asignación y el otorgamiento del rol MUST ser atómicos.

#### Scenario: El organizador asigna un supervisor
- **WHEN** el organizador del torneo asigna a un usuario con rol `SUPERVISOR` que no supervisa ningún torneo
- **THEN** responde 201 y el usuario figura en el listado de supervisores del torneo

#### Scenario: El SADMIN asigna un supervisor
- **WHEN** un `SADMIN` asigna a un usuario con rol `SUPERVISOR` en un torneo ajeno
- **THEN** responde 201

#### Scenario: Un ADMIN que no organiza el torneo no puede asignar
- **WHEN** un `ADMIN` que no es el organizador del torneo intenta asignar un supervisor
- **THEN** responde 403 y no se crea ninguna asignación

#### Scenario: Un supervisor no puede asignar a otros
- **WHEN** un usuario con rol `SUPERVISOR` (aunque supervise ese torneo) intenta asignar un supervisor
- **THEN** responde 403

#### Scenario: Torneo inexistente
- **WHEN** se asigna un supervisor a un `torneoId` que no existe
- **THEN** responde 404

#### Scenario: Usuario inexistente
- **WHEN** el `usuarioId` del body no corresponde a ningún usuario
- **THEN** responde 404

#### Scenario: El usuario no tiene el rol SUPERVISOR
- **WHEN** el organizador asigna a un usuario que no tiene el rol `SUPERVISOR` (por ejemplo, un `JUGADOR`)
- **THEN** responde 201, el usuario queda como supervisor del torneo y conserva sus roles anteriores más `SUPERVISOR`

#### Scenario: La asignación falla y el rol no se otorga
- **WHEN** la asignación responde 409 (ya supervisa otro torneo, o es el organizador) para un usuario sin el rol `SUPERVISOR`
- **THEN** los roles del usuario no cambian

#### Scenario: Quien no puede asignar tampoco otorga el rol
- **WHEN** un `ADMIN` que no organiza el torneo intenta asignar a un usuario sin el rol `SUPERVISOR`
- **THEN** responde 403 y los roles del usuario no cambian

#### Scenario: El usuario ya supervisa otro torneo
- **WHEN** se asigna a un usuario que ya es supervisor de otro torneo
- **THEN** responde 409 y la asignación original queda intacta

#### Scenario: El usuario ya supervisa este torneo
- **WHEN** se asigna a un usuario que ya es supervisor de este mismo torneo
- **THEN** responde 409

#### Scenario: El organizador no puede ser su propio supervisor
- **WHEN** se asigna como supervisor al organizador del torneo
- **THEN** responde 409

#### Scenario: Identificadores mal formados
- **WHEN** `torneoId` o `usuarioId` no son UUID válidos
- **THEN** responde 400

#### Scenario: Asignaciones simultáneas del mismo usuario
- **WHEN** dos pedidos asignan al mismo usuario a torneos distintos a la vez
- **THEN** uno responde 201 y el otro 409, y el usuario queda como supervisor de un solo torneo

### Requirement: Quitar un supervisor de un torneo
El sistema SHALL exponer `DELETE /torneos/:torneoId/supervisores/:usuarioId` que elimina la asignación y responde 204. El sistema MUST NOT modificar los roles del usuario ni los pronósticos que ese usuario haya cargado, y MUST NOT bloquear la baja por la existencia de pronósticos cargados por él.

#### Scenario: El organizador quita un supervisor
- **WHEN** el organizador del torneo quita a un supervisor asignado
- **THEN** responde 204 y el usuario deja de figurar en el listado

#### Scenario: El SADMIN quita un supervisor
- **WHEN** un `SADMIN` quita a un supervisor de un torneo ajeno
- **THEN** responde 204

#### Scenario: Sin permisos para quitar
- **WHEN** un `ADMIN` que no organiza el torneo, o un `SUPERVISOR`, intenta quitar a un supervisor
- **THEN** responde 403 y la asignación sigue vigente

#### Scenario: El usuario no es supervisor de ese torneo
- **WHEN** se quita a un usuario que no es supervisor de ese torneo (aunque lo sea de otro)
- **THEN** responde 404 y no se modifica ninguna asignación

#### Scenario: Torneo inexistente al quitar
- **WHEN** el `torneoId` no existe
- **THEN** responde 404

#### Scenario: Quitar con pronósticos cargados
- **WHEN** se quita a un supervisor que cargó pronósticos de jugadores
- **THEN** responde 204, los pronósticos siguen existiendo sin cambios y el usuario conserva el rol `SUPERVISOR`

#### Scenario: Un ex supervisor pierde acceso al torneo
- **WHEN** un usuario quitado intenta listar o resolver solicitudes de ingreso de ese torneo
- **THEN** responde 403

### Requirement: Listar los supervisores de un torneo
El sistema SHALL exponer `GET /torneos/:torneoId/supervisores` que devuelve la lista de supervisores del torneo, cada uno con `usuarioId`, `email`, `nombre`, `apellido` y `asignadoEn`, ordenada por `asignadoEn` ascendente. Pueden consultarla el `SADMIN`, el organizador del torneo y los supervisores de ese torneo.

#### Scenario: El organizador lista supervisores
- **WHEN** el organizador consulta un torneo con dos supervisores
- **THEN** responde 200 con los dos, en orden de asignación

#### Scenario: Torneo sin supervisores
- **WHEN** el organizador consulta un torneo sin supervisores
- **THEN** responde 200 con una lista vacía

#### Scenario: Un supervisor del torneo puede listar
- **WHEN** un supervisor asignado a ese torneo consulta la lista
- **THEN** responde 200

#### Scenario: Sin permisos para listar
- **WHEN** un `ADMIN` que no organiza el torneo o un supervisor de otro torneo consulta la lista
- **THEN** responde 403

#### Scenario: Torneo inexistente al listar
- **WHEN** el `torneoId` no existe
- **THEN** responde 404

### Requirement: La pertenencia al torneo se valida por torneo, no por rol
El sistema SHALL usar el rol `SUPERVISOR` únicamente para habilitar las rutas, y MUST validar en cada operación que el usuario sea organizador o supervisor del torneo concreto (o `SADMIN`).

#### Scenario: Supervisor de otro torneo
- **WHEN** un supervisor del torneo A intenta listar los supervisores del torneo B
- **THEN** responde 403

#### Scenario: Un rol sin habilitación no llega al caso de uso
- **WHEN** un `JUGADOR` sin rol `ADMIN` ni `SUPERVISOR` invoca cualquiera de las tres rutas
- **THEN** responde 403 por el guard de roles

### Requirement: Los supervisores gestionan las solicitudes de ingreso de su torneo
El sistema SHALL permitir que un supervisor asignado a un torneo liste, acepte y rechace las solicitudes de ingreso de ese torneo, y MUST NOT permitírselo para otros torneos. Esto aplica desde el momento de la asignación y deja de aplicar al quitarlo.

#### Scenario: Supervisor recién asignado acepta una solicitud
- **WHEN** un usuario es asignado como supervisor y acepta una solicitud pendiente de ese torneo
- **THEN** responde 200 y el jugador queda como participante

#### Scenario: Supervisor de otro torneo
- **WHEN** un supervisor intenta aceptar una solicitud de un torneo que no supervisa
- **THEN** responde 403
