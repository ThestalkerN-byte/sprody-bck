# Diseño: buscador general de usuarios

## Decisiones
| # | Decisión |
|---|---|
| D1 | ADMIN busca por email exacto (sin distinguir mayúsculas) **y** por prefijo de `nombre \|\| ' ' \|\| COALESCE(apellido,'')`. Nunca subcadena ni prefijo de email. El email se devuelve al ADMIN solo si coincidió exactamente. |
| D2 | Mínimo 3 caracteres: un trigrama necesita 3 para que el índice GIN filtre. |
| D3 | Cuatro índices `gin_trgm_ops`: email, nombre, apellido y nombre completo (misma expresión que la consulta). |
| D4 | No se exige que el ADMIN organice un torneo. |
| D5 | `query-helpers.ts` pasa a `src/infrastructure/http/`. |
| D6 | `AssignSupervisor` no valida `activo` (sin cambios). |
| D7 | El ADMIN no ve información de supervisión (ni id ni booleano). SADMIN ve `supervisaTorneoId`. |
| D8 | El usuario que busca se excluye en los dos modos: no tiene sentido asignarse a uno mismo y simplifica el contrato. |

## Riesgo de enumeración
El rol ADMIN lo tiene cualquier organizador. Con subcadena, un ADMIN podría recorrer `aaa`, `aab`, … y juntar todos los emails. Mitigaciones del modo restringido: solo email exacto o prefijo de nombre, email visible solo si ya lo conocía, sin paginado ni total, `limit` máximo 10, solo activos y 30 búsquedas por minuto.

## Capas
- Dominio: `src/domain/abstract/users/user-search.ts` (`UserSearchRepository`, `UserSearchRow`, `UserSearchMode`).
- Aplicación: `src/application/users/search-users.ts` decide el modo por rol, recorta el `limit`, pide `limit + 1` y calcula `hasMore`.
- Infraestructura: `pg-user-search.repository.ts` con dos SQL literales (`SEARCH_FULL_SQL`, `SEARCH_RESTRICTED_SQL`); `prefixPattern` en `sql-like.ts` comparte el escape con `containsPattern`.
- HTTP: `SearchUsersQueryDto`, `user-search-admin.presenter.ts`, `UserSearchResponseDto`; handler `@Get()` con `@Roles('ADMIN')` y `@Throttle` de 30/min.

## Relevancia
`CASE`: 0 email exacto, 1 email que empieza con el texto (solo SADMIN), 2 nombre / apellido / nombre completo que empieza con el texto, 3 resto (solo SADMIN). Desempate por `lower(nombre)`, `lower(apellido)` y `id`.
