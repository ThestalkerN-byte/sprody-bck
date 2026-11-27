# Diseño: eliminar un partido

> Lo marcado **(d#)** depende de una decisión (al final). Cerradas con la recomendación de cada una: d1=C, d2=A, d3=A, d4=A, d5=A, d6=A, d7=A.

## Contrato HTTP

`DELETE /torneos/:torneoId/partidos/:partidoId?borrarPronosticos=true`

| | |
|---|---|
| Path | `torneoId` y `partidoId` con `ParseUUIDPipe` (si no, 400). |
| Query | `borrarPronosticos` opcional, `true` \| `false`, default `false`. `DeleteMatchQueryDto` con `@IsOptional() @IsBoolean() @Transform(strictBoolean)` (regla `bounded-dto-fields`: `"false"` no puede volverse `true`). Cualquier otra clave: 400 (`forbidNonWhitelisted`). |
| Body | Ninguno. El handler no declara `@Body`. |
| Éxito | `204` sin cuerpo (`@HttpCode(204)`, `@ApiNoContentResponse`), como las otras bajas (`DELETE .../participantes/:usuarioId`, `DELETE .../supervisores/:usuarioId`) **(d5)**. |
| Decoradores | `@Delete(':torneoId/partidos/:partidoId')`, `@HttpCode(204)`, `@Roles('ADMIN', 'SUPERVISOR')` **(d3)**, `@Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })`, `@ApiOperation`, `@ApiParam(TORNEO_PARAM)`, `@ApiParam(PARTIDO_PARAM)`, `@ApiQuery({ name: 'borrarPronosticos', required: false, type: Boolean })`, `@ApiErrors(400, 401, 403, 404, 409, 429)`. No es ruta anónima, así que `route-requires-throttle` no lo exige, pero se declara igual que el resto de escrituras del controller. |

### Errores, en el orden en que se evalúan
| # | Código | Cuándo | Error de aplicación | Cuerpo |
|---|---|---|---|---|
| 1 | 401 | sin sesión | (guard) | |
| 2 | 403 | debe cambiar la contraseña (`MustChangePasswordGuard`) o rol global sin `ADMIN`/`SUPERVISOR`/`SADMIN` (`RolesGuard`) | (guard) | |
| 3 | 400 | UUID inválido, query inválida, repetida o desconocida (los pipes corren después de los guards) | (Nest) | formato estándar de `ValidationPipe` |
| 4 | 404 | el torneo no existe | `TournamentNotFoundError` | `{ statusCode, message, error }` |
| 5 | 403 | no gestiona **ese** torneo | `NotAllowedToManageTournamentError` | |
| 6 | 409 | torneo finalizado (pre-chequeo en el caso de uso y re-chequeo en `lockTournament`) | `TournamentFinishedError` | `motivo: "torneo_finalizado"` **(d6)** |
| 7 | 404 | el partido no existe **en ese torneo** (bajo lock, `r.torneo_id = $1`) | `MatchNotFoundError` | mismo mensaje para inexistente y ajeno (IDOR) |
| 8 | 409 | partido jugado **(d2)** | `MatchNotEditableError('No se puede eliminar un partido ya jugado')` | `motivo: "partido_jugado"` **(d6)** |
| 9 | 409 | pendiente con pronósticos y sin `borrarPronosticos=true` **(d1)** | `MatchHasPredictionsError(n)` (nuevo) | `motivo: "con_pronosticos"`, `pronosticos: n` |
| 10 | 429 | más de `ESCRITURAS_POR_MINUTO` (30) por minuto | (throttler) | |

- Se chequea el permiso (5) **antes** que el estado (6) y que el partido (7): quien no gestiona el torneo recibe 403 sin enterarse de si está finalizado ni de si el partido existe. `AddTournamentTeam`, `CreateMatch`, `UpdateMatch`, `RecordMatchResult` y `ResolveJoinRequest` chequeaban finalizado antes del permiso; desde la revisión quedan en el mismo orden y lo vigila la regla de lint `sprody/permission-before-state`.
- `MatchHasPredictionsError` se mapea a 409 en `TournamentErrorFilter.translate`, y el filtro agrega `motivo` (`reasonOf`) y `pronosticos` al cuerpo **(d6)**.
- `motivo` sale de un campo `reason: ConflictReason` del error: `MatchHasPredictionsError` y `TournamentFinishedError` lo tienen siempre (así **todo** 409 de torneo finalizado de la API trae `motivo: "torneo_finalizado"`, es un campo nuevo y no rompe nada); `MatchNotEditableError` lo tiene opcional y solo este endpoint lo pasa (`partido_jugado`). El `PATCH` de partido sigue sin `motivo`.

Ejemplo de 409 con pronósticos:
```json
{ "statusCode": 409, "message": "El partido tiene 3 pronósticos: para eliminarlo igual enviá borrarPronosticos=true", "error": "Conflict", "motivo": "con_pronosticos", "pronosticos": 3 }
```

## Capas
- **Dominio** (`src/domain/match/`):
  - `fixture.ts`: `DeleteMatchCommand { tournamentId, matchId, deletePredictions: boolean }`, `DeletableMatchSnapshot { matchId, status, predictions: number }` y `DeleteMatchSummary { match: FixtureMatch /* foto previa al borrado */, deletedPredictions: number, updatedStandings: number }`.
  - `fixture.repository.ts`: `abstract deleteMatch(command: DeleteMatchCommand, guard: DeleteGuard): Promise<DeleteMatchSummary>`, con `DeleteGuard = (snapshot: DeletableMatchSnapshot | null) => void`. Mismo patrón que `ResultGuard`: la regla vive en aplicación y el repo la evalúa con el estado leído bajo lock.
  - `src/domain/match/match-deletion-audit.ts`: `MatchDeletionAudit` con `record(entry: MatchDeletionAuditEntry): void` (junto al resto del dominio de partidos; el de usuarios está en `domain/abstract/users`).
- **Aplicación** (`src/application/tournaments/`):
  - `delete-match.ts`: `DeleteMatch(tournaments, supervisors, fixture, audit)`.
    1. `findById` → 404; `assertCanManage` → 403; `isFinished` → 409 (pre-chequeo barato).
    2. `fixture.deleteMatch({ tournamentId, matchId, deletePredictions }, (s) => assertMatchDeletable(s, deletePredictions))`.
    3. Con el resultado ya commiteado, `audit.record(...)`. Si el log falla no se revierte nada (es best effort, como `LogUserSearchAudit`): el caso de uso atrapa la excepción y responde 204 igual.
  - `assertMatchDeletable(snapshot, deletePredictions)` (en `delete-match.ts` o `match-guards.ts`): `null` → `MatchNotFoundError`; `status === 'jugado'` → `MatchNotEditableError` **(d2)**; `predictions > 0 && !deletePredictions` → `MatchHasPredictionsError(predictions)` **(d1)**.
  - `errors.ts`: `MatchHasPredictionsError extends TournamentApplicationError` con `readonly predictions: number`.
- **Infraestructura**:
  - `PgFixtureRepository.deleteMatch` (abajo).
  - `src/infrastructure/logging/log-match-deletion.audit.ts`: `LogMatchDeletionAudit` con `Logger('MatchDeletionAudit')` y `JSON.stringify({ evento: 'partido_eliminado', ...entry })` **(d4)**.
- **HTTP**: handler `eliminarPartido` en `PartidosController`; `DeleteMatchQueryDto` en `src/torneos/dto/match.dto.ts`; wiring en `TorneosModule` (`{ provide: MatchDeletionAudit, useClass: LogMatchDeletionAudit }` y `useFactory` para `DeleteMatch`).

## Transacción (`PgFixtureRepository.deleteMatch`)
Todo dentro de `this.db.withTransaction(async (client) => { ... })`, en el **mismo método** (lo exige `tournament-write-requires-lock`, que no ve funciones auxiliares de módulo):

1. `if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();` — primer lock de la transacción; rechaza finalizado; resultado chequeado (`lock-result-checked`).
2. Partido del torneo, bloqueado, con la cantidad de pronósticos:
   ```sql
   SELECT p.id, p.estado,
          (SELECT count(*)::int FROM pronosticos pr WHERE pr.partido_id = p.id) AS pronosticos
   FROM partidos p JOIN rondas r ON r.id = p.ronda_id
   WHERE r.torneo_id = $1 AND p.id = $2
   FOR UPDATE OF p
   ```
3. `guard(row ? { matchId, status, predictions } : null)`; si no hay fila, `throw new MatchNotFoundError()` (por si la guardia no lanza).
4. `const match = await findFixtureMatch(client, tournamentId, matchId)` — foto para la auditoría (equipos, jornada).
5. `DELETE FROM partidos WHERE id = $1` (los pronósticos caen por `ON DELETE CASCADE`). SQL literal y parametrizado (`no-sql-interpolation`).
6. Si `row.pronosticos > 0`:
   - `const totals = await recalcTotals(client, tournamentId)` — recalcula `primer_pronostico` (MIN de `created_at` de los pronósticos que quedan) y, si en el futuro se permite borrar jugados (d2-B), también puntos y aciertos.
   - `const places = totals.length > 0 ? await recalcPlaces(client, tournamentId) : []`.
   - `updatedStandings = new Set([...totals, ...places]).size`.
   - Sin pronósticos no se toca `posiciones`: nada de lo que suma o desempata cambió.
7. Devuelve `{ match, deletedPredictions: row.pronosticos, updatedStandings }`.

`scoring.ts` no se usa: no se puntúa nada nuevo. Los totales salen de `RECALC_TOTALS_SQL`, que suma `puntos_obtenidos` ya calculados por la regla del dominio.

## Concurrencia
Todas las escrituras de un torneo pasan por `lockTournament` (`FOR NO KEY UPDATE` sobre `torneos`), así que la eliminación se serializa con:

| En paralelo con | Si gana el otro | Si gana la eliminación |
|---|---|---|
| Pronóstico (`PUT .../pronostico` o bulk) | se guarda; la eliminación ve `pronosticos > 0` → 409 `con_pronosticos` (sin flag) o lo borra (con flag) | el pronóstico no encuentra el partido → 404 (bulk: 404 con `detalles`) |
| Carga de resultado | queda `jugado`; la eliminación → 409 `partido_jugado` | la carga → 404 |
| Edición del partido (`PATCH`) | se edita; después se borra | el PATCH → 404 |
| Otra eliminación del mismo partido | la segunda → 404 | — |
| Finalizar torneo | la eliminación → 409 `torneo_finalizado` | finalizar ve un pendiente menos |

- La cantidad del 409 `con_pronosticos` es la del momento: si entre el 409 y el reintento con `borrarPronosticos=true` entra otro pronóstico, también se borra. Es aceptable (el gestor ya confirmó borrar "los pronósticos de este partido"); si no, ver variante en d1.
- `FOR UPDATE OF p` además del lock del torneo no es estrictamente necesario, pero deja el patrón igual a `updateMatch` y `record`.
- No hace falta `SERIALIZABLE` ni reintentos.

## Auditoría (d4)
Entrada del log, una línea JSON:
```json
{ "evento": "partido_eliminado", "torneoId": "...", "partidoId": "...", "jornada": 3,
  "localId": "...", "visitanteId": "...", "estado": "pendiente", "fecha": "2026-12-01T18:00:00.000Z",
  "pronosticosEliminados": 3, "posicionesActualizadas": 2, "actorId": "...", "en": "2026-11-27T12:00:00.000Z" }
```
- Sin emails, sin nombres de usuarios, sin marcadores pronosticados.
- Solo eventos exitosos.

## Migración
No hace falta:
- `pronosticos_partido_id_fk` ya es `ON DELETE CASCADE` y es la única FK hacia `partidos` (`grep "REFERENCES partidos" database/schema.sql`).
- Los triggers de `partidos` (`partidos_validar`, `partidos_set_updated_at`) y `pronosticos` (`pronosticos_validar`, `pronosticos_set_updated_at`) son `BEFORE INSERT OR UPDATE`: no corren en `DELETE`.
- `posiciones_validar` corre en el `INSERT ... ON CONFLICT DO UPDATE` del recálculo, que solo escribe filas de participantes actuales: no falla.
- `rondas` no se toca.

## Documentación (`docs/endpoints-nuevos.md`)
- Sección 2 → tabla **Fixture**: fila nueva
  `| DELETE | /torneos/:torneoId/partidos/:partidoId?borrarPronosticos= | Gestores | Elimina un partido pendiente. Con pronósticos responde 409 (motivo con_pronosticos, pronosticos: N) salvo borrarPronosticos=true, que los borra y recalcula posiciones. Jugado o torneo finalizado: 409. 204 sin cuerpo. |`
- Debajo de la tabla, una viñeta: "La fecha no se borra aunque quede sin partidos".
- Sección "Errores comunes": aclarar que algunos 409 traen `motivo` para que el front distinga **(d6)**.
- Sección 8 (Despliegue): "Eliminar partido: sin migración".
- Swagger: descripción del `@ApiOperation` con las mismas reglas.

## Tests
- **Unitarios** (`src/application/tournaments/fixture.use-cases.spec.ts`, nuevo `describe('DeleteMatch')`):
  - 404 torneo; 403 no gestor (y no llama al repo); 409 finalizado (pre-chequeo); supervisor de ese torneo y SADMIN pasan.
  - Pasa `deletePredictions` tal cual al repo.
  - Audita solo si el repo devolvió bien, con los campos esperados (y sin email).
  - `assertMatchDeletable`: `null` → 404; jugado → `MatchNotEditableError`; pendiente con 0 → ok; con 3 sin flag → `MatchHasPredictionsError` con `predictions = 3`; con 3 y flag → ok.
- **Filtro** (`tournament-error.filter.spec.ts`): `MatchHasPredictionsError` → 409 con `motivo` y `pronosticos`; los otros 409 con su `motivo` **(d6)**.
- **e2e** (`test/torneos-fixture.e2e-spec.ts`):
  - 204 sin cuerpo; 400 por UUID inválido, por `borrarPronosticos=si` y por query extra; 401 sin sesión; 403 con rol JUGADOR; la ruta tiene `@Throttle`.
  - Mapeo de cada error de aplicación al código y cuerpo de la tabla.
- **pg** (`test/fixture.pg-spec.ts` o nuevo `test/eliminar-partido.pg-spec.ts`):
  - Pendiente sin pronósticos: se borra, la ronda queda, `roundFixture` la lista con 0 partidos, `posiciones` intacta.
  - Con pronósticos sin flag: 409 con la cantidad y no se borra nada.
  - Con pronósticos y flag: pronósticos borrados; un jugador cuyo primer pronóstico era de ese partido cambia `primer_pronostico`; `posiciones` coincide con `LIVE_RANKING_SQL` en un escenario con un partido jugado y empates.
  - Jugado: 409 y nada cambia.
  - Partido de otro torneo: 404 y el partido del otro torneo sigue.
  - Torneo finalizado: 409.
  - Concurrencia (dos conexiones): eliminación vs pronóstico; eliminación vs carga de resultado; doble eliminación. Verificar los dos órdenes posibles de la tabla de concurrencia.
  - Rollback: si el recálculo falla (forzado), el partido y sus pronósticos siguen.
- **Lint**: `npm run lint` sin disables nuevos.

---

## Contrato para el front (SprodyFront)

> Sección autocontenida para delegar la adaptación del front. Repo `../SprodyFront` (Next.js). Archivos: `src/lib/api.ts`, `src/lib/types/torneos.ts`, `src/components/TorneoDetalle.tsx` (backoffice: organizador/SADMIN, ruta `src/app/backoffice/torneos/[id]`), `src/components/TorneoDetalleSupervisor.tsx` + `src/components/FixtureTorneo.tsx` (ruta `src/app/supervisor/torneos/[id]`), `src/components/feedback/FeedbackProvider.tsx`.

### Endpoint
- `DELETE ${API_URL}/torneos/${torneoId}/partidos/${partidoId}` y, para confirmar pronósticos, `...?borrarPronosticos=true`.
- Sin body ni `Content-Type`. Usar `fetchConSesion` (renueva sesión ante 401).
- `204` → sin cuerpo: **no** llamar `res.json()` en éxito.
- Error → cuerpo JSON `{ statusCode, message, error, motivo?, pronosticos? }`. `message` está en castellano y se puede mostrar tal cual.

### `src/lib/api.ts`
```ts
/** Error de la API con el código y el cuerpo, para decidir qué mostrar. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly datos: Record<string, unknown> = {}) {
    super(message);
  }
}

// Elimina un partido. Con pronósticos el back responde 409 { motivo: "con_pronosticos", pronosticos }
// salvo que se mande borrarPronosticos=true.
export async function apiEliminarPartido(
  torneoId: string,
  partidoId: string,
  opciones: { borrarPronosticos?: boolean } = {}
): Promise<void> {
  const query = opciones.borrarPronosticos ? "?borrarPronosticos=true" : "";
  const res = await fetchConSesion(`${API_URL}/torneos/${torneoId}/partidos/${partidoId}${query}`, {
    method: "DELETE",
  });
  if (res.ok) return;
  const data = await res.json().catch(() => ({}));
  throw new ApiError(data.message || "Error al eliminar el partido", res.status, data);
}
```
- `ApiError` es nuevo; el resto de funciones siguen lanzando `Error`. `mensajeDeError(err)` sigue funcionando porque `ApiError` extiende `Error`.

### Tipos (`src/lib/types/torneos.ts`)
```ts
export type MotivoConflictoPartido = "con_pronosticos" | "partido_jugado" | "torneo_finalizado";
```

### Dónde va el botón
- **`TorneoDetalle.tsx`, pestaña "Fixture"**, en cada `<li className="fixture-partido">`: botón "Eliminar" (`btn btn-outline-danger btn-sm` o ícono de tacho) con `aria-label={\`Eliminar ${local} vs ${visitante}\`}`.
  - Visible solo si: el partido **no** está jugado (`!p.jugado`) **(d2)**, el torneo **no** está `Finalizado`, y `p.id` es UUID (`/^[0-9a-fA-F-]{36}$/`, igual que `confirmarResultado`).
- **`TorneoDetalleSupervisor.tsx`** **(d7)**: `FixtureTorneo` recibe un prop opcional nuevo `onEliminarPartido?: (p: PartidoFixture, numeroFecha: number) => void` y dibuja el botón con las mismas condiciones. Los partidos locales de prueba (`id` `partido-<timestamp>`, no UUID) se quitan solo del estado, sin llamar a la API.
- Mientras se elimina, `eliminandoId` (estado) deshabilita ese botón para evitar doble clic.

### Flujo (con `useConfirm` y `useToast`; nunca `window.confirm`, lo bloquea ESLint)
```ts
const confirmar = useConfirm();
const toast = useToast();

async function eliminarPartido(p: PartidoFixture, numeroFecha: number) {
  const nombre = `${equipoPorId(p.equipoLocalId)?.nombre ?? "Local"} vs ${equipoPorId(p.equipoVisitanteId)?.nombre ?? "Visitante"}`;
  if (!(await confirmar({
    titulo: "¿Eliminar partido?",
    mensaje: `${nombre} (Fecha ${numeroFecha}). No se puede deshacer.`,
    textoConfirmar: "Eliminar",
    peligroso: true,
  }))) return;

  setEliminandoId(p.id);
  try {
    try {
      await apiEliminarPartido(id, p.id);
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 409 && err.datos.motivo === "con_pronosticos")) throw err;
      const n = Number(err.datos.pronosticos) || 0;
      if (!(await confirmar({
        titulo: `Este partido tiene ${n} ${n === 1 ? "pronóstico" : "pronósticos"}`,
        mensaje: "Si lo eliminás, se borran los pronósticos que cargaron los jugadores y se recalcula la tabla de posiciones. No se puede deshacer.",
        textoConfirmar: "Eliminar igual",
        peligroso: true,
      }))) return;
      await apiEliminarPartido(id, p.id, { borrarPronosticos: true });
    }
    toast.exito("Partido eliminado");
    refrescarTrasEliminar(p, numeroFecha);
  } catch (err) {
    manejarErrorEliminar(err);
  } finally {
    setEliminandoId(null);
  }
}
```
- La primera confirmación es siempre la misma: el front **no sabe** si hay pronósticos (`GET /partidos` no trae la cantidad). Sólo el 409 lo dice, y con la cantidad real bajo lock.
- No se manda `borrarPronosticos=true` en el primer intento: si un jugador pronosticó un segundo antes, el back frena y el gestor se entera.

### Manejo de cada error (toasts: la acción ya terminó y no hay modal abierto)
| Respuesta | Qué hacer |
|---|---|
| `204` | `toast.exito("Partido eliminado")` y refrescar (abajo). |
| `409` `con_pronosticos` | Segunda confirmación (arriba). Si cancela, no hacer nada. |
| `409` `partido_jugado` | `toast.error(err.message)` y recargar la fecha: alguien cargó el resultado mientras tanto. |
| `409` `torneo_finalizado` | `toast.error(err.message)`, recargar el torneo (su `estado`) y ocultar los botones de gestión. |
| `404` | `toast.info("El partido ya no existe")` y recargar la fecha (otro gestor lo borró). |
| `403` | `toast.error(err.message)` ("No tenés permisos para gestionar este torneo"). No reintentar. |
| `401` | `fetchConSesion` ya intentó renovar; si sigue en 401 la sesión murió y `borrarSesionLocal()` ya corrió: `toast.error("Tu sesión venció. Volvé a iniciar sesión.")`. |
| `429` | `toast.error("Hiciste demasiados cambios seguidos. Esperá un minuto y probá de nuevo.")`. |
| `400` / otro / red | `toast.error(mensajeDeError(err, "No se pudo eliminar el partido"))`. Un 400 es un bug del front (id mal armado). |

`MensajeError` + `useErrorModal` solo si el botón se pone **dentro** de un modal (por ejemplo, un futuro modal "Editar partido"): ahí el error va en el modal en vez de toast.

### Actualizar la UI (`refrescarTrasEliminar`)
- Volver a pedir la fecha con `cargarPartidosFixture(numeroFecha)`. **Ojo:** el front arma el selector con `res.meta.jornadas.filter((j) => j.partidos > 0 || j.numero === 1)`. Si la fecha quedó sin partidos (y no es la 1), desaparece del selector y el índice queda apuntando mal. Regla:
  - si quedaban otros partidos en esa fecha → `cargarPartidosFixture(numeroFecha)`;
  - si era el último → `cargarPartidosFixture()` (sin jornada: el back devuelve la jornada por defecto).
- Pestaña "Resultados": usa el mismo `fixture`, así que se actualiza sola; además borrar `borradores[p.id]`.
- "Partidos pendientes" del resumen: se deriva de `fixture`, se actualiza solo.
- Tabla de posiciones: si se borraron pronósticos pueden cambiar puestos (desempate). Volver a pedir `apiListarPosiciones` la próxima vez que se muestre la pestaña (o en el momento si está visible).
- La fecha (ronda) **sigue existiendo** en el back: "Agregar partido" puede volver a usar ese número. Con `plFechaNum === "nueva"` el front usa `max(fixture.numero) + 1`; si se borró el último partido de la fecha más alta, ese número se reutiliza, y está bien.
- No hacer actualización optimista: borrar recién después del 204 (o recargar).

### Criterios de aceptación del front
- Gestor borra un partido pendiente sin pronósticos: una confirmación, toast de éxito, el partido desaparece.
- Con pronósticos: dos confirmaciones, la segunda con la cantidad; cancelar la segunda no borra nada.
- Partido jugado o torneo finalizado: no hay botón.
- Borrar el último partido de una fecha deja el selector en una fecha válida.
- Ningún `window.confirm`/`alert`; lint del front pasa.

---

## Decisiones (cerradas: d1=C, d2=A, d3=A, d4=A, d5=A, d6=A, d7=A)

**d1. ¿Qué pasa si el partido ya tiene pronósticos (y sigue pendiente)?**
Ejemplo: el organizador cargó "River vs Boca" en la Fecha 3 pero era "River vs Racing". Ya pronosticaron 12 jugadores, así que el `PATCH` no lo deja corregir.
- **A. Prohibir siempre (409):** igual que el `PATCH`. Pero el organizador queda trabado sin salida: no puede ni corregir ni borrar.
- **B. Borrar sin preguntar:** se pierden los 12 pronósticos sin aviso; si un jugador pronosticó mientras el gestor miraba la pantalla, se borra igual.
- **C. Borrar solo con confirmación explícita (`borrarPronosticos=true`):** el primer intento responde 409 "tiene 12 pronósticos"; el front pregunta de nuevo y reintenta con el flag.
- Variante de C: mandar `borrarPronosticos=12` y que el back exija que la cantidad coincida (si entró un pronóstico más, otro 409). Más seguro, más complejo.
- **Recomendación: C** (sin la variante). Es lo que asume el diseño.

**d2. ¿Se puede borrar un partido que ya se jugó?**
Ejemplo: se cargó el resultado de un partido que después se anuló por la federación.
- **A. No (409):** hoy no existe "deshacer un resultado" (D7 de pronósticos); borrar un jugado cambia puntos y quizá quién cobra premio, y además destrabaría D8 (premios y plantilla editables otra vez).
- **B. Sí, solo organizador/SADMIN y con `borrarPronosticos=true`:** se borran sus pronósticos con sus puntos y se recalcula todo (`recalcTotals` + `recalcPlaces`; el diseño ya lo soporta).
- **Recomendación: A** por ahora. Si aparece el caso real, B es un cambio chico sobre este diseño.

**d3. ¿El supervisor del torneo puede borrar partidos?**
Ejemplo: Juan es supervisor del torneo "Liga del Barrio" y cargó un partido repetido.
- **A. Sí:** igual que crear y editar partidos y cargar resultados (que mueve el ranking mucho más que esto).
- **B. Solo organizador y SADMIN:** como la baja de participantes. El supervisor tendría que pedírselo al organizador.
- **C. Mixto:** supervisor solo sin pronósticos; con pronósticos, organizador/SADMIN.
- **Recomendación: A.** Coherente con el resto del fixture y más simple en el front.

**d4. ¿Cómo se audita?**
Ejemplo: un jugador reclama "mi pronóstico de la Fecha 3 desapareció".
- **A. Log estructurado** (`partido_eliminado`, como la auditoría de búsqueda de usuarios): sin migración; se consulta en los logs del servidor.
- **B. Tabla `partidos_eliminados`** (copia del partido + quién + cuándo + cantidad): consultable por SQL y por un futuro endpoint, pero suma migración y una tabla más.
- **Recomendación: A.** Si después se quiere mostrar en la app, pasar a B.

**d5. ¿Qué responde el borrado exitoso?**
- **A. `204` sin cuerpo:** como las demás bajas de la API.
- **B. `200` con resumen** `{ pronosticosEliminados, posicionesActualizadas }`, como la carga de resultado.
- **Recomendación: A.** El front ya sabe la cantidad por el 409 previo y de todos modos recarga.

**d6. ¿Cómo distingue el front entre los distintos 409?**
Ejemplo: "tiene pronósticos" (pedir segunda confirmación) vs "ya se jugó" (mostrar error) vs "torneo finalizado".
- **A. Campo `motivo`** en el cuerpo (`con_pronosticos` | `partido_jugado` | `torneo_finalizado`) más `pronosticos` en el primero. Hay que agregarlo en `TournamentErrorFilter` solo para estos errores (o para todos los 409 de partido).
- **B. Comparar el texto de `message`:** frágil, se rompe si se cambia una coma.
- **C. Reusar `detalles: [{ partidoId, motivo }]`** como la carga masiva, extendiendo `MatchIssue.motivo`: mismo formato que ya existe, pero un array para un solo partido es raro.
- **Recomendación: A**, poniendo `motivo` en `MatchHasPredictionsError` (obligatorio) y, ya que se toca, en `TournamentFinishedError` y en el `MatchNotEditableError` de este endpoint.

**d7. ¿Se agrega el botón también en la vista del supervisor ahora?**
`TorneoDetalleSupervisor` todavía crea partidos solo en memoria (ids `partido-<timestamp>`), así que esa vista está a medio conectar.
- **A. Sí:** prop `onEliminarPartido` en `FixtureTorneo`; API para ids UUID, local para los de prueba.
- **B. Solo backoffice** (`TorneoDetalle`) y el supervisor cuando se conecte su "Agregar partido".
- **Recomendación: A** si d3 = A (si no, B).
