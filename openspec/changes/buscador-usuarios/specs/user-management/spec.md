## ADDED Requirements

### Requirement: Buscador general de usuarios
El sistema SHALL ofrecer `GET /usuarios` para ADMIN y SADMIN, con `busqueda` obligatoria de 3 a 100 caracteres y `limit` de 1 a 20 (10 por defecto), respondiendo `{ items, limit, hayMas }` sin total.

#### Scenario: SADMIN busca por subcadena
- GIVEN un SADMIN autenticado
- WHEN busca un texto contenido en el email, nombre o apellido de usuarios, activos o no
- THEN recibe esos usuarios con email, roles, activo y supervisaTorneoId, ordenados por relevancia

#### Scenario: ADMIN no puede descubrir emails
- GIVEN un ADMIN autenticado
- WHEN busca una parte de un email (por ejemplo `@x.com`)
- THEN no recibe resultados

#### Scenario: ADMIN busca por email completo o comienzo de nombre
- GIVEN un ADMIN autenticado
- WHEN busca un email completo (sin distinguir mayúsculas) o el comienzo de "nombre apellido"
- THEN recibe solo usuarios activos con id, nombre y apellido, y el email solo del que coincidió exactamente
- AND el `limit` se recorta a 10

#### Scenario: el que busca no aparece
- WHEN cualquier usuario busca un texto que lo incluye
- THEN no aparece en los resultados

#### Scenario: acceso
- WHEN llama un JUGADOR o un SUPERVISOR
- THEN responde 403
- AND la búsqueda número 31 del minuto responde 429
