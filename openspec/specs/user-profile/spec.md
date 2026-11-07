# user-profile Specification

## Purpose
Permite que un usuario mantenga actualizados los datos de su perfil (nombre, apellido, fecha de nacimiento y ubicación) y que un superadministrador pueda corregirlos en cualquier cuenta.

## Requirements

### Requirement: Edición parcial del perfil
El sistema SHALL exponer `PATCH /usuarios/:usuarioId` para actualizar los campos `nombre`, `apellido`, `fechaNacimiento` y la ubicación (`paisId`, `provinciaId`, `ciudadId`) de un usuario. Los campos omitidos MUST conservar su valor actual. El body SHALL traer al menos un campo editable.

#### Scenario: Se actualiza un solo campo
- **WHEN** el usuario autenticado envía `PATCH /usuarios/<su id>` con `{ "nombre": "Lucía" }`
- **THEN** el sistema responde 200, el nombre queda en "Lucía" y el resto de los datos no cambia

#### Scenario: Se actualizan varios campos
- **WHEN** el usuario envía `nombre`, `apellido` y `fechaNacimiento` válidos
- **THEN** el sistema responde 200 con los tres valores nuevos

#### Scenario: Body sin campos editables
- **WHEN** el usuario envía `{}`
- **THEN** el sistema responde 400 con `{ message: "Datos inválidos", errors: [...] }`

#### Scenario: Se rechaza un campo no editable
- **WHEN** el body incluye `email`, `contrasena`, `roles`, `activo` o `mustChangePassword`
- **THEN** el sistema responde 400 y no modifica ningún dato

### Requirement: Autorización de la edición
El sistema SHALL permitir editar un perfil solo al propio usuario o a un usuario con rol `SADMIN`. Cualquier otro usuario autenticado MUST recibir 403. Un request sin sesión MUST recibir 401.

#### Scenario: El usuario edita su propia cuenta
- **WHEN** un usuario con rol `JUGADOR` edita su propio `usuarioId`
- **THEN** el sistema responde 200

#### Scenario: Un usuario edita la cuenta de otro
- **WHEN** un usuario sin rol `SADMIN` edita un `usuarioId` que no es el suyo
- **THEN** el sistema responde 403 y no modifica nada, exista o no esa cuenta

#### Scenario: SADMIN edita cualquier cuenta
- **WHEN** un `SADMIN` edita el perfil de otro usuario existente
- **THEN** el sistema responde 200 con los datos actualizados de ese usuario

#### Scenario: Usuario inexistente
- **WHEN** un `SADMIN` edita un `usuarioId` que no existe
- **THEN** el sistema responde 404

#### Scenario: Sin sesión
- **WHEN** el request no trae un token válido
- **THEN** el sistema responde 401

### Requirement: Validación de los datos del perfil
El sistema SHALL aplicar a los campos enviados las mismas reglas que el registro: `nombre` y `apellido` no vacíos tras recortar espacios y de hasta 120 caracteres; `fechaNacimiento` con formato `YYYY-MM-DD`, fecha real y anterior al día de hoy. `nombre`, `apellido` y `fechaNacimiento` MUST NOT aceptar `null` ni vacío. Los errores MUST responderse con 400 y la forma `{ message: "Datos inválidos", errors: [{ field, message }] }`.

#### Scenario: Nombre vacío
- **WHEN** el body trae `{ "nombre": "   " }`
- **THEN** el sistema responde 400 con un error sobre el campo `nombre`

#### Scenario: Nombre demasiado largo
- **WHEN** `apellido` supera los 120 caracteres
- **THEN** el sistema responde 400 con un error sobre `apellido`

#### Scenario: Fecha de nacimiento futura o inexistente
- **WHEN** `fechaNacimiento` es una fecha futura, la de hoy o una inexistente como `2020-02-31`
- **THEN** el sistema responde 400 con un error sobre `fechaNacimiento`

#### Scenario: Espacios sobrantes
- **WHEN** `nombre` llega como `"  Ana "`
- **THEN** el sistema guarda `"Ana"`

### Requirement: Ubicación consistente
El sistema SHALL exigir que `paisId`, `provinciaId` y `ciudadId` se envíen juntos y que la terna sea una ubicación existente (país, provincia dentro del país, ciudad dentro de la provincia). Enviar solo parte de la terna MUST resultar en 400.

#### Scenario: Ubicación válida
- **WHEN** el body trae una terna `paisId`, `provinciaId`, `ciudadId` existente y coherente
- **THEN** el sistema responde 200 con la nueva ubicación

#### Scenario: Ubicación incoherente
- **WHEN** la ciudad no pertenece a la provincia indicada
- **THEN** el sistema responde 400 con un error sobre `ciudad` y la ubicación guardada no cambia

#### Scenario: Ubicación incompleta
- **WHEN** el body trae `paisId` pero no `provinciaId` ni `ciudadId`
- **THEN** el sistema responde 400 con errores sobre los campos faltantes

### Requirement: Respuesta y persistencia
El sistema SHALL responder 200 con el perfil actualizado en el mismo formato público del login: `{ id, nombre, apellido, email, fechaNacimiento, paisId, provinciaId, ciudadId, roles, mustChangePassword }`, sin exponer el hash de contraseña. La actualización MUST persistir los cambios y refrescar `updated_at`. Los campos `email`, contraseña, roles, `activo` y `debe_cambiar_password` MUST NOT modificarse.

#### Scenario: Formato de respuesta
- **WHEN** la edición es exitosa
- **THEN** el cuerpo contiene exactamente las claves públicas del usuario, con `roles` actuales y sin `passwordHash`

#### Scenario: Persistencia
- **WHEN** tras editar se consulta el perfil
- **THEN** los valores nuevos están guardados y `updated_at` es posterior al anterior

### Requirement: La edición de roles no cambia
El sistema SHALL mantener `PATCH /usuarios/:usuarioId/roles` exclusivo de `SADMIN` y sin cambios de comportamiento.

#### Scenario: Un usuario no SADMIN intenta cambiar roles
- **WHEN** un usuario común envía `PATCH /usuarios/<su id>/roles`
- **THEN** el sistema responde 403 como hasta ahora
