## Capas

- **Dominio**: `PageRequest`/`Page<T>`/`totalPages`/`offsetOf`; `TournamentSearchCriteria` y la proyección de lectura `TournamentCard` (torneo + nombre de deporte + cantidad de participantes). El puerto `TournamentRepository` suma `search(criteria, page)`.
- **Aplicación**: `ListTournaments.execute(actor | null, query)` decide la visibilidad: Explorar sin restricción de pertenencia; `onlyMine` exige actor y filtra por miembro (organizador, supervisor o participante); `all` exige actor SADMIN. `onlyMine` + `all` → `ValidationFailedError` (400). Sin sesión → `NotAuthenticatedError` (401). Sin SADMIN → `NotAllowedToListAllTournamentsError` (403).
- **Infraestructura**: dos queries con el mismo `WHERE` parametrizado (count + página). El texto se escapa (`\`, `%`, `_`) y se usa `ILIKE ... ESCAPE '\'`. La pertenencia usa `EXISTS` para no duplicar filas. `token_invitacion` se selecciona como `NULL`. Si el total es 0 no se consulta la página.
- **HTTP**: `ListTournamentsQueryDto` (page 1..10000, limit 1..50, busqueda 2..100 recortada y vacía → ignorada, `deporteId` UUID, `tipo` enum, booleanos estrictos `"true"`/`"false"`). `@OptionalAuth()` en la ruta; el guard JWT carga la sesión si el token es válido y si no sigue anónimo.

## Riesgos

- `count(*)` por pedido en tablas grandes; mitigado por índices. Se puede pasar a estimación más adelante.
- Explorar muestra metadatos de torneos privados (nombre, descripción, sede); es intencional para solicitar ingreso.

## Ajustes por revisión de seguridad (2026-11-23)
- **Tarjeta reducida**: la proyección `TournamentCard` trae `viewerIsMember` (calculado en SQL con el usuario que mira). El caso de uso decide `full` / `restricted`: un privado de un no miembro solo expone id, nombre, deporte, visibilidad y participantes. `todos=true` (SADMIN) siempre devuelve `full`: es el valor propio de ese modo.
- **Proyección de lectura**: `search` ya no construye la entidad `Tournament` (que tenía el token en null y podía borrar el link si se reutilizaba en `update`). Devuelve `TournamentCard`, sin campo de token.
- **Una sola consulta**: página + total con `count(*) OVER()`. Si la página pedida está fuera de rango, se repite la consulta con `LIMIT 1 OFFSET 0` solo para conocer el total. El SQL es una constante literal (sin interpolar).
- **DoS**: `page` máx. 200, `busqueda` mín. 3 (el índice trigram necesita 3 caracteres), `@nestjs/throttler` solo en `GET /torneos` (60/min por IP) y `statement_timeout` en el pool (`DB_STATEMENT_TIMEOUT_MS`, default 5000 ms).
- **Texto seguro**: `nombre` y `descripcion` rechazan `\p{Cc}` y U+202A–U+202E / U+2066–U+2069; `descripcion` admite `\n` y vacía se guarda como null.
- **Cambio de contraseña pendiente**: en rutas `@OptionalAuth` ese usuario se trata como anónimo, para no dar un 403 que se esquiva quitando el token.
- **Proxy**: el throttler toma la IP de `req.ip`; detrás de un proxy hay que configurar `trust proxy` en Express o todos los clientes compartirían el mismo límite.

