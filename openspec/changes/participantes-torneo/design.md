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
