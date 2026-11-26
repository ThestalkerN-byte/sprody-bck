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
El rol ADMIN lo tiene cualquier organizador. Con subcadena, un ADMIN podría recorrer `aaa`, `aab`, … y juntar todos los emails. Mitigaciones del modo restringido: solo email exacto o prefijo de nombre, email visible solo si ya lo conocía, sin paginado ni total, `limit` máximo 10, solo activos y 30 búsquedas por minuto (más los ajustes de abajo).

### Ajustes de la revisión de seguridad
- **Barrido por prefijos (riesgo aceptado y mitigado).** Probando prefijos de 3 letras y agregando letras cuando `hayMas` es true, un ADMIN puede obtener id, nombre y apellido de todos los usuarios activos (nunca emails ni roles). No se cierra del todo: se vuelve lento y deja rastro.
  - El límite cuenta **por usuario**, no por IP (`UserThrottlerGuard`): rotar IPs no lo saltea.
  - Cupo diario de **300 búsquedas por usuario** (`@CupoDiario`, throttler `diario`).
  - Auditoría por log estructurado (`UserSearchAudit` → `LogUserSearchAudit`) de cada búsqueda en modo restringido: `userId`, `mode`, `textLength`, `resultCount`, `hasMore`. No guarda el texto buscado (puede ser un email o un nombre).
- **Oráculo de email exacto (aceptado).** Un ADMIN puede confirmar que un email está registrado y activo buscándolo completo. No agrega información: `POST /auth/register` ya responde "El correo ya está registrado" a cualquiera. Si se cierra, tiene que ser en los dos lugares.
- **Defensa en profundidad.** `SEARCH_RESTRICTED_SQL` no lee roles ni supervisión, y el email solo sale con `CASE WHEN lower(email) = lower($1)`. Cada modo tiene su tipo de fila (`FullUserSearchRow`, `RestrictedUserSearchRow`) y el resultado es una unión discriminada por `mode`: pasar una fila restringida al presenter del modo full no compila.
- **Migración.** Sin cambios: bloquea escrituras en `usuarios` mientras crea los índices (el login sigue andando). Se corre con la API detenida.
- **Swagger.** Aclara que el ADMIN no puede buscar solo por apellido y que los límites son por usuario.

## Límite de pedidos por usuario (toda la API)
`UserThrottlerGuard` reemplaza al `ThrottlerGuard` global y se registra como `APP_GUARD` en `AuthModule`, **después** de `JwtAuthGuard`, `MustChangePasswordGuard` y `RolesGuard`, para que `request.auth` ya esté resuelto. `ThrottlerModule.forRoot` también vive en `AuthModule`.
- Con sesión el tracker es `usuario:<id>`; sin sesión, `ip:<ip>` (respeta `TRUST_PROXY`).
- Consecuencia: un pedido sin sesión a una ruta protegida responde 401 antes de contar el límite. Verificar un token inválido no consulta la base, así que no abre un costo nuevo.
- La regla de lint `no-local-throttler-guard` prohíbe también `@UseGuards(UserThrottlerGuard)`.

## Capas
- Dominio: `src/domain/abstract/users/user-search.ts` (`UserSearchRepository` con `searchFull` y `searchRestricted`, `FullUserSearchRow`, `RestrictedUserSearchRow`, `UserSearchMode`) y `user-search-audit.ts` (puerto `UserSearchAudit`).
- Aplicación: `src/application/users/search-users.ts` decide el modo por rol, recorta el `limit`, pide `limit + 1`, calcula `hasMore` y audita el modo restringido.
- Infraestructura: `pg-user-search.repository.ts` con dos SQL literales (`SEARCH_FULL_SQL`, `SEARCH_RESTRICTED_SQL`); `prefixPattern` en `sql-like.ts` comparte el escape con `containsPattern`; `logging/log-user-search.audit.ts`; `http/user-throttler.guard.ts` (`UserThrottlerGuard`, `throttlers()`, `@CupoDiario`).
- HTTP: `SearchUsersQueryDto`, `user-search-admin.presenter.ts`, `UserSearchResponseDto`; handler `@Get()` con `@Roles('ADMIN')`, `@Throttle` de 30/min y `@CupoDiario(300)`.

## Relevancia
`CASE`: 0 email exacto, 1 email que empieza con el texto (solo SADMIN), 2 nombre / apellido / nombre completo que empieza con el texto, 3 resto (solo SADMIN). Desempate por `lower(nombre)`, `lower(apellido)` y `id`.
