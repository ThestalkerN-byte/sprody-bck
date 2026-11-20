## Capas

- **Dominio**: `PageRequest`/`Page<T>`/`totalPages`/`offsetOf`; `TournamentSearchCriteria` y la proyección de lectura `TournamentCard` (torneo + nombre de deporte + cantidad de participantes). El puerto `TournamentRepository` suma `search(criteria, page)`.
- **Aplicación**: `ListTournaments.execute(actor | null, query)` decide la visibilidad: Explorar sin restricción de pertenencia; `onlyMine` exige actor y filtra por miembro (organizador, supervisor o participante); `all` exige actor SADMIN. `onlyMine` + `all` → `ValidationFailedError` (400). Sin sesión → `NotAuthenticatedError` (401). Sin SADMIN → `NotAllowedToListAllTournamentsError` (403).
- **Infraestructura**: dos queries con el mismo `WHERE` parametrizado (count + página). El texto se escapa (`\`, `%`, `_`) y se usa `ILIKE ... ESCAPE '\'`. La pertenencia usa `EXISTS` para no duplicar filas. `token_invitacion` se selecciona como `NULL`. Si el total es 0 no se consulta la página.
- **HTTP**: `ListTournamentsQueryDto` (page 1..10000, limit 1..50, busqueda 2..100 recortada y vacía → ignorada, `deporteId` UUID, `tipo` enum, booleanos estrictos `"true"`/`"false"`). `@OptionalAuth()` en la ruta; el guard JWT carga la sesión si el token es válido y si no sigue anónimo.

## Riesgos

- `count(*)` por pedido en tablas grandes; mitigado por índices. Se puede pasar a estimación más adelante.
- Explorar muestra metadatos de torneos privados (nombre, descripción, sede); es intencional para solicitar ingreso.
