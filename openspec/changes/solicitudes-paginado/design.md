# Diseño

## Capas
- **Dominio:** puerto de lectura `JoinRequestListingRepository` (`join-request-listing.ts`), separado de `JoinRequestRepository` para no mezclar el listado del backoffice con el agregado. Se elimina `JoinRequestRepository.listByTournament`, que quedó sin uso.
- **Aplicación:** `ListJoinRequests.execute(actor, torneoId, { page, limit, status?, search? })`. Orden de chequeo igual que antes: 404 si el torneo no existe, después `assertCanManage`. El texto de búsqueda se recorta y, vacío, se ignora.
- **Infraestructura:** `PgJoinRequestListingRepository`, consulta literal parametrizada (sin interpolación): `$1` torneo, `$2` estado o null, `$3` patrón ILIKE escapado con `containsPattern` o null, `$4` LIMIT, `$5` OFFSET. Total con `count(*) OVER()`. Si la página queda fuera de rango, un `count(*)` barato por torneo y estado (sin búsqueda), o el mismo listado con LIMIT 1 (con búsqueda).
- **HTTP:** `ListJoinRequestsQueryDto` (reemplaza al `ParseEnumPipe`), presenter `join-request-admin.presenter.ts` y `AdminJoinRequestPageResponseDto` para Swagger.

## Decisiones
1. **Sin filtro por defecto:** el estado se pide con `estado`; sin él devuelve todas, igual que antes.
2. **Búsqueda:** nombre, apellido, "nombre apellido" y parte del email, como en participantes.
3. **Email del solicitante:** se devuelve. La ruta es solo para gestores (`assertCanManage`), con el mismo criterio que participantes y supervisores. El presenter lleva el `oxlint-disable` justificado de `sprody/no-sensitive-in-presenter`.
4. **Orden:** siempre FIFO (`solicitada_en ASC, id ASC`), también para resueltas.
5. **`resueltaPor`:** sigue siendo un UUID.
6. **Índice:** `(torneo_id, estado, solicitada_en, id)` reemplaza a `(torneo_id, estado)`, que quedaba cubierto por su prefijo. Sin `estado` se usa el prefijo `torneo_id` más un sort, aceptable por volumen.
7. **Respuesta siempre paginada**, aunque no vengan `page` ni `limit`.
8. **`limit` máximo:** 50.

## Seguridad
- Autorización sin cambios: `@Roles('ADMIN','SUPERVISOR')` y `assertCanManage`.
- `@Throttle(LISTADO_POR_MINUTO)`: la búsqueda por parte del email queda acotada a los solicitantes de un torneo que el gestor ya ve.
- SQL literal parametrizado; `limit` y `page` acotados ponen tope al OFFSET.
- Es solo lectura: no toma `lockTournament`.

## Migración
Idempotente, dentro de una transacción y sin CONCURRENTLY: correrla con la API detenida. Requiere `2026-11-25-participantes.sql`.
