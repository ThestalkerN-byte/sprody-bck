## Why

El front necesita una grilla de torneos para "Explorar" (público/jugador) y "Mis Torneos" (backoffice y jugador). Hoy no existe ninguna ruta de listado y la tabla `torneos` no tiene descripción para mostrar o buscar.

## What Changes

- Nueva ruta `GET /torneos` paginada (`page`, `limit`), con filtros `busqueda` (nombre o descripción), `deporteId`, `tipo` (`publico`/`privado`), `soloMisTorneos` y `todos`.
- Respuesta `{ data, meta: { page, limit, total, totalPages } }`; cada tarjeta suma `deporteNombre` y `cantidadParticipantes`. Nunca expone el token de invitación.
- Nueva columna `torneos.descripcion varchar(500)` (opcional en alta y edición, se devuelve en el torneo).
- Nuevo decorador `@OptionalAuth()`: la ruta acepta anónimos; un token inválido o vencido se trata como anónimo.
- Índices: `pg_trgm` + GIN sobre `nombre` y `descripcion`, y `(created_at DESC, id DESC)`.
- Helper de paginación de dominio (`src/domain/shared/pagination.ts`) reutilizable por los próximos listados.
- Migración para bases existentes en `database/migrations/2026-11-20-listar-torneos.sql`.
- No hay cambios **BREAKING** (el torneo suma el campo `descripcion`).

## Decisiones del usuario

1. Se agrega la columna `descripcion` y la búsqueda cubre nombre o descripción.
2. Explorar lista públicos **y privados**: los privados se muestran para poder solicitar ingreso (`POST /torneos/:id/unirse`).
3. `todos=true` es el modo de visualización total del SADMIN (401 sin sesión, 403 sin rol SADMIN). Combinado con `soloMisTorneos=true` responde 400.
4. Token inválido en la ruta opcional: anónimo.
5. `busqueda` vacía o solo espacios se ignora (no filtra ni da 400).
6. Orden `created_at DESC, id DESC`.
7. Índices trigram ahora.
8. La tarjeta suma nombre del deporte y cantidad de participantes; sin rol del usuario.

## Impact

- Código: `src/domain/shared/`, `src/domain/tournament/`, `src/application/tournaments/list-tournaments.ts`, `src/infrastructure/persistence/pg-tournament.repository.ts`, `src/auth/` (guard y decorador), `src/torneos/` (DTO, presenter, controller, módulo), `src/swagger/`.
- Base de datos: columna e índices nuevos (`schema.sql` + migración).
