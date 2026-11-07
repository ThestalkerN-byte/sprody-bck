# tournament-management Specification

## Purpose
Permite que el organizador (rol ADMIN) y el SADMIN creen torneos y administren sus datos, con reglas de puntuación y rondas generadas al alta, y con control de visibilidad y de campos que no pueden cambiar una vez que el torneo arrancó.

## Requirements

### Requirement: Crear un torneo
El sistema SHALL permitir a un usuario con rol ADMIN o SADMIN crear un torneo mediante `POST /torneos`. El organizador del torneo MUST ser el usuario autenticado. Un usuario sin rol ADMIN ni SADMIN (por ejemplo SUPERVISOR o JUGADOR) MUST recibir 403. El sistema SHALL responder 201 con los datos del torneo creado, sin exponer el token de invitación.

#### Scenario: Un ADMIN crea un torneo público
- **WHEN** un ADMIN envía datos válidos con visibilidad `publico`
- **THEN** el sistema responde 201 con el torneo y `organizadorId` igual al id del ADMIN autenticado

#### Scenario: Un SADMIN crea un torneo
- **WHEN** un SADMIN envía datos válidos
- **THEN** el sistema responde 201 y el SADMIN queda como organizador

#### Scenario: Un SUPERVISOR no puede crear torneos
- **WHEN** un SUPERVISOR envía `POST /torneos`
- **THEN** el sistema responde 403 y no crea nada

### Requirement: Datos y validaciones del alta
El alta SHALL exigir `nombre` (no vacío tras recortar espacios, hasta 150 caracteres), `deporteId`, `formato` (`liga`, `eliminacion` o `grupos`), `visibilidad` (`publico` o `privado`) y `cantidadRondas` (entero de 1 a 100). SHALL aceptar de forma opcional `plantillaId`, `ciudad` (hasta 120), `complejo` (hasta 150), `fechaLimitePronosticos` (fecha ISO futura), `criterioDesempate` (`puntos_aciertos_fecha`, por defecto) y `puestosConPremio` (entero mayor o igual a 0, por defecto 0). Un dato inválido o un campo desconocido MUST producir 400 indicando el campo.

#### Scenario: Faltan campos obligatorios
- **WHEN** el body no incluye `nombre` ni `cantidadRondas`
- **THEN** el sistema responde 400 con un error por cada campo faltante

#### Scenario: Cantidad de rondas fuera de rango
- **WHEN** `cantidadRondas` es 0 o 101
- **THEN** el sistema responde 400 y no crea el torneo

#### Scenario: Deporte inactivo o inexistente
- **WHEN** `deporteId` no existe o el deporte está inactivo
- **THEN** el sistema responde 400 con error en `deporteId` y no crea el torneo

#### Scenario: Plantilla inactiva o inexistente
- **WHEN** se envía una `plantillaId` que no existe o está inactiva
- **THEN** el sistema responde 400 con error en `plantillaId` y no crea el torneo

### Requirement: Reglas de puntuación y rondas al alta
Al crear un torneo el sistema SHALL, en una única operación atómica, guardar el torneo, copiar las reglas de la plantilla elegida como reglas propias del torneo y generar las rondas numeradas de 1 a `cantidadRondas`. Si cualquier paso falla, no MUST quedar nada persistido. Editar la plantilla después NO MUST alterar las reglas del torneo ya creado.

#### Scenario: Alta con plantilla
- **WHEN** se crea un torneo con `plantillaId` de una plantilla con dos reglas y `cantidadRondas` 3
- **THEN** el torneo tiene esas dos reglas con los mismos puntos y tres rondas numeradas 1, 2 y 3

#### Scenario: Alta sin plantilla
- **WHEN** se crea un torneo sin `plantillaId`
- **THEN** el torneo se crea sin reglas de puntuación y con sus rondas generadas

#### Scenario: Falla a mitad del alta
- **WHEN** ocurre un error al generar las rondas
- **THEN** no queda ni el torneo ni sus reglas en la base

### Requirement: Visibilidad y token de invitación al alta
Un torneo público SHALL crearse sin token de invitación. Un torneo privado SHALL crearse sin token; el organizador lo genera después con `POST /torneos/:torneoId/invitacion`.

#### Scenario: Torneo privado recién creado
- **WHEN** se crea un torneo con visibilidad `privado`
- **THEN** el torneo se crea sin token de invitación y los jugadores ingresan por solicitud

### Requirement: Editar un torneo
El sistema SHALL permitir `PATCH /torneos/:torneoId` solo al organizador de ese torneo o a un SADMIN. Un ADMIN que no es el organizador MUST recibir 403 y un SUPERVISOR MUST recibir 403. Un torneo inexistente MUST dar 404. El PATCH SHALL ser parcial: solo cambian los campos enviados y un body sin campos MUST dar 400. `ciudad`, `complejo` y `fechaLimitePronosticos` SHALL aceptar `null` para vaciarse. Las validaciones de cada campo MUST ser las del alta. La respuesta SHALL ser 200 con el torneo actualizado.

#### Scenario: El organizador edita el nombre
- **WHEN** el organizador envía `{ "nombre": "Copa 2027" }`
- **THEN** el sistema responde 200 y el nombre cambia sin tocar los demás campos

#### Scenario: Un ADMIN de otro torneo intenta editar
- **WHEN** un ADMIN que no es el organizador envía un PATCH
- **THEN** el sistema responde 403 y no cambia nada

#### Scenario: Un SADMIN edita cualquier torneo
- **WHEN** un SADMIN envía un PATCH sobre un torneo ajeno
- **THEN** el sistema responde 200

#### Scenario: Torneo inexistente
- **WHEN** se hace PATCH sobre un id que no existe
- **THEN** el sistema responde 404

#### Scenario: Body vacío
- **WHEN** el body no trae ningún campo editable
- **THEN** el sistema responde 400

#### Scenario: Se vacía la ciudad
- **WHEN** el organizador envía `{ "ciudad": null }`
- **THEN** la ciudad del torneo queda vacía

### Requirement: Campos congelados una vez iniciado el torneo
`deporteId` y `formato` SHALL poder cambiarse solo mientras el torneo no tenga participantes, equipos ni partidos. `cantidadRondas` SHALL poder cambiarse solo mientras el torneo no tenga partidos; al cambiarla el sistema MUST agregar las rondas faltantes o borrar las sobrantes (que están vacías) de forma atómica con el cambio. `plantillaId` y las reglas de puntuación NO MUST poder editarse con este método. Si se intenta cambiar un campo congelado, el sistema MUST responder 409 sin modificar nada, salvo que el valor enviado sea igual al actual.

#### Scenario: Cambiar formato con participantes
- **WHEN** el torneo tiene participantes y se envía un `formato` distinto al actual
- **THEN** el sistema responde 409 y el torneo no cambia

#### Scenario: Aumentar rondas sin partidos
- **WHEN** el torneo tiene 3 rondas, no tiene partidos y se envía `cantidadRondas` 5
- **THEN** el torneo queda con rondas 1 a 5

#### Scenario: Reducir rondas sin partidos
- **WHEN** el torneo tiene 5 rondas vacías y se envía `cantidadRondas` 3
- **THEN** se borran las rondas 4 y 5 y el torneo queda con 3

#### Scenario: Cambiar rondas con partidos
- **WHEN** el torneo tiene partidos y se envía otra `cantidadRondas`
- **THEN** el sistema responde 409 y el torneo no cambia

#### Scenario: Se reenvía el mismo valor
- **WHEN** el torneo tiene partidos y se envía `cantidadRondas` igual a la actual junto con un nuevo `nombre`
- **THEN** el sistema responde 200 y actualiza el nombre

### Requirement: Cambio de visibilidad
Al pasar un torneo de privado a público el sistema SHALL borrar su token de invitación en la misma operación. Al pasar de público a privado el sistema SHALL dejar el token vacío; el organizador lo genera con `POST /torneos/:torneoId/invitacion`. Los participantes existentes y las solicitudes pendientes MUST conservarse.

#### Scenario: Privado a público
- **WHEN** el organizador cambia a `publico` un torneo privado con token
- **THEN** el torneo queda público, sin token, y el link anterior deja de resolver

#### Scenario: Público a privado
- **WHEN** el organizador cambia a `privado` un torneo público con participantes
- **THEN** el torneo queda privado sin token y los participantes siguen siéndolo
