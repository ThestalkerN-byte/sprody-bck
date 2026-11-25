# Paginado de solicitudes de ingreso

## Por qué
`GET /torneos/:torneoId/solicitudes` devolvía todas las solicitudes del torneo en un array, sin límite. Si un torneo privado recibe muchas solicitudes de golpe, la lista empuja todo el contenido de la pantalla hacia abajo (petición 4). Además, cada solicitud traía solo el id del usuario, y el gestor no tenía con qué decidir.

## Qué cambia
- Query `page` (1 por defecto, hasta 200), `limit` (10 por defecto, hasta 50), `estado` y `busqueda`.
- `estado` no tiene valor por defecto: sin él devuelve todas. La bandeja de pendientes envía `estado=pendiente`.
- `busqueda` por nombre, apellido o parte del email del solicitante.
- **Rompe compatibilidad:** la respuesta pasa de array a `{ data, meta }`.
- Cada solicitud suma `solicitante { id, nombre, apellido, email }`; se mantiene `usuarioId`.
- Orden FIFO estable: `solicitada_en`, `id`.
- Límite de 60 pedidos por minuto por IP.

## Impacto
- Migración `database/migrations/2026-11-26-solicitudes-paginado.sql`: índice `(torneo_id, estado, solicitada_en, id)` que reemplaza a `(torneo_id, estado)`.
- El front tiene que leer `res.data`. No se encontró ningún consumidor actual en `SprodyFront`.
- Aceptar, rechazar y unirse no cambian.
