## ADDED Requirements

### Requirement: Costo de inscripción y alias de transferencia de un torneo privado
El sistema SHALL guardar en cada torneo un `costoInscripcion` (`number | null`) y un `aliasTransferencia` (`string | null`), informativos (sin seguimiento de pagos). `null` en el costo significa inscripción gratis. Solo un torneo **privado** puede tener costo. Costo y alias van siempre juntos: los dos con valor o los dos en `null`. La base lo garantiza con `CHECK` y la API responde 400 con `errors[{ field, message }]` (formato de `ValidationFailedError` / `validationExceptionFactory`).

#### Scenario: crear un privado con costo
- **WHEN** un ADMIN crea un torneo `visibilidad: "privado"` con `costoInscripcion: 5000` y `aliasTransferencia: "torneo.sprody.mp"`
- **THEN** responde 201 y el cuerpo trae `costoInscripcion: 5000` y `aliasTransferencia: "torneo.sprody.mp"`

#### Scenario: crear un privado gratis
- **WHEN** se crea un privado sin los dos campos, o con los dos en `null`
- **THEN** responde 201 con `costoInscripcion: null` y `aliasTransferencia: null`

#### Scenario: costo fuera de rango o no entero
- **WHEN** `costoInscripcion` es `0`, negativo, mayor a 999999999, decimal (`1500.5`) o un texto (`"5000"`)
- **THEN** responde 400 en `costoInscripcion` y no se crea ni modifica nada

#### Scenario: alias con formato BCRA
- **WHEN** `aliasTransferencia` (ya recortado en los extremos) cumple `^(?:[A-Za-z0-9.-]{6,20}|[0-9]{22})$`
- **THEN** se acepta y se guarda recortado (por ejemplo `"  mi.alias-1  "` se guarda `"mi.alias-1"`), sin pasar a minúsculas (`"TORNEO.Sprody.MP"` se guarda igual, d13), solo por formato (un CBU/CVU de 22 dígitos no se valida contra su dígito verificador, d14) y aunque sea solo numérico de 6 a 20 caracteres (`"123456"`, d15)

#### Scenario: alias inválido
- **WHEN** el alias tiene menos de 6 o entre 21 y 22 caracteres no numéricos, más de 22 caracteres, espacios internos, `ñ`, tildes, `_`, `@` u otros símbolos, o es un número de 21 o 23 dígitos
- **THEN** responde 400 en `aliasTransferencia` con "Debe ser un alias (6 a 20 letras, números, punto o guion) o un CBU/CVU de 22 dígitos"

#### Scenario: alias vacío
- **WHEN** `aliasTransferencia` es `""` o solo espacios
- **THEN** se trata como `null` (y aplica la regla de que van juntos)

#### Scenario: costo sin alias o alias sin costo
- **WHEN** el estado final del torneo queda con costo y sin alias
- **THEN** responde 400 en `aliasTransferencia` con "Es obligatorio si la inscripción tiene costo"
- **WHEN** el estado final queda con alias y sin costo
- **THEN** responde 400 en `costoInscripcion` con "Es obligatorio si se indica un alias de transferencia"

#### Scenario: costo o alias en un torneo público
- **WHEN** se envía `costoInscripcion` o `aliasTransferencia` con valor y el torneo es (o queda, por el mismo `PATCH`) público
- **THEN** responde 400 "Solo para torneos privados" en cada campo enviado con valor; enviar `null` en un público no es error

#### Scenario: la base rechaza un estado inconsistente
- **WHEN** se intenta escribir directo en `torneos` un costo sin alias, un alias sin costo, costo en un público, costo 0 o un alias con otro formato
- **THEN** la base rechaza la escritura por `CHECK`

### Requirement: Edición del costo y el alias
El sistema SHALL permitir cambiar costo y alias por `PATCH /torneos/:torneoId` (organizador del torneo o SADMIN, torneo no finalizado), validando el **estado combinado** (lo actual más lo enviado), aunque el torneo ya tenga participantes.

#### Scenario: cambiar solo el monto
- **WHEN** un privado con costo 5000 y alias recibe `{ costoInscripcion: 8000 }`
- **THEN** responde 200 con `costoInscripcion: 8000` y el alias de antes, aunque haya participantes

#### Scenario: pasar a gratis
- **WHEN** se envía `{ costoInscripcion: null }`
- **THEN** responde 200 y quedan `costoInscripcion: null` y `aliasTransferencia: null` (el alias se borra solo)

#### Scenario: pasar a gratis mandando alias
- **WHEN** se envía `{ costoInscripcion: null, aliasTransferencia: "otro.alias" }`
- **THEN** responde 400 en `costoInscripcion` ("Es obligatorio si se indica un alias de transferencia")

#### Scenario: borrar solo el alias
- **WHEN** un privado con costo recibe `{ aliasTransferencia: null }`
- **THEN** responde 400 en `aliasTransferencia` ("Es obligatorio si la inscripción tiene costo")

#### Scenario: poner costo a un privado gratis sin alias
- **WHEN** un privado gratis recibe `{ costoInscripcion: 3000 }`
- **THEN** responde 400 en `aliasTransferencia`

#### Scenario: de privado a público
- **WHEN** un privado con costo recibe `{ visibilidad: "publico" }`
- **THEN** responde 200, el torneo queda público y `costoInscripcion`, `aliasTransferencia` y el token de invitación quedan en `null`

#### Scenario: a público mandando null
- **WHEN** un privado con costo recibe `{ visibilidad: "publico", costoInscripcion: null }` o `{ visibilidad: "publico", aliasTransferencia: null }`
- **THEN** responde 200 y el torneo queda público y gratis (costo y alias en `null`)

#### Scenario: de público a privado con costo
- **WHEN** un público recibe `{ visibilidad: "privado", costoInscripcion: 2000, aliasTransferencia: "0000003100010000000001" }`
- **THEN** responde 200 con los dos campos guardados

#### Scenario: torneo finalizado o sin permiso
- **WHEN** se edita el costo de un torneo finalizado, o lo edita quien no es su organizador ni SADMIN
- **THEN** responde 409 o 403 como cualquier otro campo del `PATCH` (el permiso se chequea antes que el estado)

### Requirement: Visibilidad del costo y el alias en GET /torneos
El sistema SHALL decidir en `ListTournaments.toListItem`, con el actor, qué ve cada lector. Sin sesión (o con un token que `GET /torneos` trata como anónimo) no se exponen costo ni alias. Con sesión y sin ser miembro de un privado, la tarjeta reducida suma `costoInscripcion` y `aliasTransferencia`. Miembros (organizador, supervisor, participante), y SADMIN con `todos=true`, reciben la tarjeta completa con los dos campos.

#### Scenario: anónimo ve un privado
- **WHEN** alguien sin sesión lista torneos y aparece un privado con costo
- **THEN** la tarjeta reducida no tiene las claves `costoInscripcion` ni `aliasTransferencia` (d11: clave ausente = no se puede ver; `null` = gratis), y ninguna parte de la respuesta contiene el alias

#### Scenario: usuario con sesión no miembro
- **WHEN** un usuario con sesión (cualquier rol: JUGADOR, ADMIN, SUPERVISOR o SADMIN sin `todos=true`, d16) lista torneos y aparece un privado del que no es miembro
- **THEN** la tarjeta reducida trae `id`, `nombre`, `deporteId`, `deporteNombre`, `visibilidad`, `cantidadParticipantes`, `costoInscripcion` y `aliasTransferencia` (con `null` si es gratis)

#### Scenario: miembro u organizador
- **WHEN** un participante, supervisor u organizador del privado lista torneos (Explorar o `soloMisTorneos=true`)
- **THEN** recibe la tarjeta completa con `costoInscripcion` y `aliasTransferencia`

#### Scenario: SADMIN
- **WHEN** un SADMIN lista con `todos=true`
- **THEN** recibe la tarjeta completa de todos los torneos con los dos campos; sin `todos=true` y sin ser miembro, la tarjeta reducida con costo y alias (como cualquier usuario con sesión)

#### Scenario: torneo público
- **WHEN** cualquiera lista un torneo público
- **THEN** la tarjeta completa trae `costoInscripcion: null` y `aliasTransferencia: null`

### Requirement: Migración idempotente
El sistema SHALL incluir `database/migrations/2026-11-29-inscripcion-torneo.sql`, en una transacción con `SET LOCAL lock_timeout`, que agrega las columnas con `ADD COLUMN IF NOT EXISTS` y los `CHECK` dentro de `DO $$ ... IF NOT EXISTS (pg_constraint) $$`.

#### Scenario: correrla dos veces
- **WHEN** se corre la migración dos veces sobre una base con torneos
- **THEN** la segunda corrida no falla ni cambia nada, los torneos existentes quedan con costo y alias en `NULL`, y `schema.sql` y la base migrada tienen las mismas columnas y constraints
