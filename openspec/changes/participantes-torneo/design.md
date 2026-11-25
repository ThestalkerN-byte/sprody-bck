# Diseño

## Decisiones del usuario
| # | Decisión |
|---|---|
| D1 | El listado devuelve el email a los gestores, con un presenter de administración aparte (`participant-admin.presenter.ts`) y la excepción a `sprody/no-sensitive-in-presenter` documentada. Mismo criterio para `supervisor.presenter.ts`. |
| D2 | `busqueda` encuentra por subcadena en nombre, apellido, "nombre apellido" y email (ILIKE escapado). Como el gestor ya ve los emails, la subcadena no filtra datos nuevos; el universo es solo el torneo. |
| D3 | El jugador puede abandonar por su cuenta (`DELETE .../participantes/me`), solo antes del primer partido jugado. |
| D4 | Solo el organizador o SADMIN dan de baja a otros. Un supervisor recibe 403. |
| D5 | Dar de baja a quien no participa responde 404. |
| D6 | Sin auditoría de bajas en esta versión (anotado en `PENDIENTES.md`). |
| D7 | Estado `finalizado` en `torneos.estado`, marcado a mano con `PATCH /finalizar`. Es definitivo. |
| D8 | Orden del listado: alta más reciente primero (`fecha_alta DESC, usuario_id`). |
| D9 | `limit` por defecto 20, máximo 100. |
| D10 | Los participantes no ven el listado (403); para ellos está `/posiciones`. |

## Baja y abandono
Una transacción con `lockTournament` como primer lock:
1. `lockTournament` (rechaza un torneo finalizado con 409).
2. Para el abandono: si hay algún partido jugado, 409.
3. `DELETE FROM torneo_participantes`. El trigger `fn_borrar_posicion_al_salir` borra su fila de `posiciones`.
4. `recalcPlaces`: puesto y `recibe_premio` de los demás.

Los pronósticos se conservan. Si la persona vuelve a entrar, `syncParticipantStanding` los vuelve a puntuar. Al organizador no se lo puede dar de baja ni puede abandonar (409).

## Torneo finalizado
- `PATCH /finalizar` toma el lock del torneo, exige que no queden partidos pendientes y cambia el estado. Si ya estaba finalizado, 409. No hay endpoint para reabrir.
- `lockTournament` lanza `TournamentFinishedError` por defecto: todo camino de escritura que toma el lock (alta, aceptar solicitud, baja, pronósticos, resultados, fixture) queda bloqueado aunque una finalización se cuele entre la lectura y la escritura.
- La edición del torneo usa su propio `FOR UPDATE` y revalida el estado ahí.
- Los casos de uso además chequean `tournament.isFinished` antes de empezar, para responder 409 sin abrir una transacción.

## Listado
Consulta literal (`pg-participant-listing.repository.ts`) con `count(*) OVER()`, el patrón escapado con `ESCAPE '\'` y el índice nuevo `torneo_participantes (torneo_id, fecha_alta DESC, usuario_id)`. Para una página fuera de rango sin búsqueda, el total sale de un `count(*)` barato.

## Ajustes de la revisión de seguridad

- **Finalizado bloquea todas las escrituras.** Además de las altas, bajas, pronósticos, resultados, fixture y ediciones, también asignar o quitar supervisores, regenerar el link de invitación y crear solicitudes. Todas toman `lockTournament` (que rechaza un torneo finalizado) y el caso de uso responde 409 antes de abrir la transacción. La creación de solicitudes ahora corre bajo el lock: una finalización en paralelo ya no puede dejar una solicitud pendiente en un torneo cerrado.
- **Finalizar rechaza las solicitudes pendientes** en la misma transacción, resueltas por quien finaliza. Si no, quedarían pendientes para siempre (resolverlas también da 409).
- **La baja es una expulsión.** `DELETE .../participantes/:usuarioId` registra la baja en `torneo_expulsiones (torneo_id, usuario_id, expulsado_por, created_at)`. Bajo el lock, el alta directa, la creación de solicitudes y la aceptación de una solicitud rechazan a un expulsado con 409 `ParticipantExpelledError` (rechazar su solicitud sí se puede). Sin esto la baja no tenía efecto: la persona volvía a unirse y, como sus pronósticos se conservan, recuperaba sus puntos. Abandonar por cuenta propia (`/me`) no expulsa. No hay endpoint de readmisión: hoy se hace borrando la fila a mano.
- **Un torneo sin partidos se puede finalizar** (decisión del usuario). Al no quedar partidos pendientes, `finalizar` lo permite aunque nunca se haya jugado nada.
- **`lockTournament` siempre se chequea:** devuelve `false` si el torneo no existe y ahora se traduce a `TournamentNotFoundError` en todos los caminos.
- **Migración:** el CHECK de `estado` se agrega `NOT VALID` y se valida aparte; crea `torneo_expulsiones` y rechaza las solicitudes pendientes de torneos ya finalizados. Sigue siendo idempotente.
- **Lint:** `sprody/tournament-write-requires-lock` y `sprody/lock-result-checked` (ver `lint/README.md`).
