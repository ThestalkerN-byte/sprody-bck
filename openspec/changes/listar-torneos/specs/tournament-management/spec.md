## ADDED Requirements

### Requirement: Listar torneos paginados
El sistema SHALL exponer `GET /torneos` con `page` (default 1, máx. 200), `limit` (default 12, máx. 50), `busqueda`, `deporteId`, `tipo`, `soloMisTorneos` y `todos`, y responder `{ data, meta: { page, limit, total, totalPages } }` ordenado por creación descendente. Cada elemento SHALL incluir los datos públicos del torneo, `descripcion`, `deporteNombre` y `cantidadParticipantes`, salvo un torneo privado visto por alguien que no es miembro, que SHALL devolverse reducido a `id`, `nombre`, `deporteId`, `deporteNombre`, `visibilidad` y `cantidadParticipantes`. Ningún elemento MUST incluir el token de invitación. El endpoint SHALL limitar a 60 pedidos por minuto por IP (429).

#### Scenario: Explorar sin sesión
- **WHEN** un usuario anónimo pide `GET /torneos`
- **THEN** responde 200 con torneos públicos (completos) y privados (reducidos)

#### Scenario: Privado de un miembro
- **WHEN** el usuario autenticado es organizador, supervisor o participante de un torneo privado
- **THEN** ese torneo se devuelve completo

#### Scenario: Token inválido en Explorar
- **WHEN** se envía un token inválido o vencido
- **THEN** el pedido se trata como anónimo y responde 200

#### Scenario: Usuario que debe cambiar la contraseña
- **WHEN** un usuario con cambio de contraseña pendiente pide `GET /torneos` con token
- **THEN** se trata como anónimo (no 403), igual que sin token

#### Scenario: Mis torneos
- **WHEN** un usuario autenticado pide `soloMisTorneos=true`
- **THEN** solo recibe torneos donde es organizador, supervisor o participante

#### Scenario: Mis torneos sin sesión
- **WHEN** se pide `soloMisTorneos=true` sin sesión
- **THEN** responde 401

#### Scenario: SADMIN ve todos
- **WHEN** un SADMIN pide `todos=true`
- **THEN** recibe todos los torneos completos, incluidos los privados de los que no es miembro

#### Scenario: Todos sin SADMIN
- **WHEN** un usuario sin rol SADMIN pide `todos=true`
- **THEN** responde 403 (401 si no hay sesión)

#### Scenario: Modos excluyentes
- **WHEN** se envían `soloMisTorneos=true` y `todos=true`
- **THEN** responde 400

#### Scenario: Búsqueda
- **WHEN** se envía `busqueda` con 3 a 100 caracteres
- **THEN** filtra por nombre o descripción tomando `%` y `_` literalmente; una búsqueda vacía se ignora

#### Scenario: Parámetros inválidos
- **WHEN** `limit` está fuera de 1..50, `page` está fuera de 1..200, `busqueda` tiene 1 o 2 caracteres, `deporteId` no es UUID, `tipo` no es `publico`/`privado` o un booleano no es `true`/`false`
- **THEN** responde 400

### Requirement: Descripción del torneo
El torneo SHALL tener una `descripcion` opcional de hasta 500 caracteres, que se puede enviar al crear, modificar o vaciar (null) al editar, y que se devuelve en la respuesta del torneo. Un texto vacío o solo espacios SHALL guardarse como null. `nombre` y `descripcion` MUST NOT contener caracteres de control ni overrides bidi (la descripción admite saltos de línea).

#### Scenario: Demasiados pedidos
- **WHEN** una misma IP supera 60 pedidos por minuto a `GET /torneos`
- **THEN** responde 429
