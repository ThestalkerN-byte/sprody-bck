# Diseño: inscripción del torneo (costo y alias)

> Decisiones aprobadas: d1–d16. d1–d10 en `proposal.md`; d11–d16 (al final) se aprobaron con la recomendación de cada una (opción A).
>
> Base del cambio: `feature/inscripcion-torneo` rebaseada sobre `production` (incluye `DELETE /torneos/:torneoId/equipos/:equipoId`, que no toca los campos del torneo). Front: `origin/main` de `../SprodyFront` (ya trae el selector gratis/con costo; el `main` local está atrasado).

## Reglas

### Costo (d1)
- `costoInscripcion`: entero JSON (`number`), de **1 a 999.999.999** (pesos, sin centavos). `null` = gratis. `0`, negativos, decimales y textos (`"5000"`): 400. El `ValidationPipe` tiene `transform: true` sin conversión implícita, así que un texto no se vuelve número.
- Columna `integer` (cabe holgado: máx. 2.147.483.647). `pg` devuelve `int4` como `number`.

### Alias (d2)
- Recorte de espacios **solo en los extremos** (`blankToNull`: `""` o solo espacios → `null`). Los espacios internos no se tocan: hacen fallar el formato.
- Regex exacta (la misma en DTO, aplicación, base y front):
  ```
  ^(?:[A-Za-z0-9.-]{6,20}|[0-9]{22})$
  ```
  - Rama 1: alias BCRA de 6 a 20 caracteres, letras ASCII (mayúsculas o minúsculas, sin `ñ` ni tildes), dígitos, `.` y `-`.
  - Rama 2: CBU/CVU de exactamente 22 dígitos. Solo formato, no dígito verificador **(d14)**.
  - Se guarda tal cual lo escribió el organizador (sin pasar a minúsculas) **(d13)**.
- Columna `varchar(22)`. DTO con `@MaxLength(22)` (lo exige `bounded-dto-fields`) y `@Matches`.
- Mensaje único de formato: "Debe ser un alias (6 a 20 letras, números, punto o guion) o un CBU/CVU de 22 dígitos".
- **El front valida igual** antes de mandar (misma regex y mismo recorte); el back es la fuente de verdad.

### Estado combinado (d3, d4, d5, d6)
La aplicación arma el **estado final** y lo valida (función pura `entryFeeErrors(final, sent)` en `tournament-fields.ts`):

1. Partir del torneo actual (en `POST`, de `null`/`null`).
2. Aplicar lo enviado (`undefined` = no enviado).
3. **d4:** si llegó `costoInscripcion: null` y no llegó `aliasTransferencia` → alias final `null`.
4. **d6:** si la visibilidad final es `publico` → costo y alias finales `null` (junto con `invitationToken: null` si la visibilidad cambió, que ya se vacía hoy). Implementado así (`finalEntryFee`), sin exigir que no se hayan enviado: un valor enviado da 400 en el paso 5, así que esto solo vacía lo que ya tenía, y cubre `{ visibilidad: "publico", aliasTransferencia: null }` (200, público y gratis) sin llegar al `CHECK`.
5. Validar:
   - visibilidad final `publico` y se envió costo o alias **con valor** → 400 "Solo para torneos privados" en cada campo enviado con valor;
   - costo ≠ null y alias = null → 400 en `aliasTransferencia`: "Es obligatorio si la inscripción tiene costo";
   - costo = null y alias ≠ null → 400 en `costoInscripcion`: "Es obligatorio si se indica un alias de transferencia".

Estos errores se suman a los de formato y a los de deporte/plantilla y salen juntos en un solo 400 (`throwIfErrors`), antes de los 409 de uso.

**d8:** cambiar costo/alias no consulta `usage()`: se puede con participantes, equipos o partidos jugados.

| Estado actual | Body del `PATCH` | Resultado |
|---|---|---|
| privado, gratis | `{ costoInscripcion: 3000, aliasTransferencia: "a.b.c.d" }` | 200, con costo |
| privado, gratis | `{ costoInscripcion: 3000 }` | 400 `aliasTransferencia` |
| privado, gratis | `{ aliasTransferencia: "a.b.c.d" }` | 400 `costoInscripcion` |
| privado, 5000 | `{ costoInscripcion: 8000 }` | 200, alias igual |
| privado, 5000 | `{ aliasTransferencia: "nuevo.alias" }` | 200 |
| privado, 5000 | `{ costoInscripcion: null }` | 200, gratis, alias `null` (d4) |
| privado, 5000 | `{ aliasTransferencia: null }` | 400 `aliasTransferencia` |
| privado, 5000 | `{ costoInscripcion: null, aliasTransferencia: "x.y.z.w" }` | 400 `costoInscripcion` |
| privado, 5000 | `{ visibilidad: "publico" }` | 200, público, costo/alias/token `null` (d6) |
| privado, 5000 | `{ visibilidad: "publico", costoInscripcion: 5000 }` | 400 `costoInscripcion` "Solo para torneos privados" (d5) |
| privado, 5000 | `{ visibilidad: "publico", costoInscripcion: null }` | 200, público y gratis |
| privado, 5000 | `{ visibilidad: "publico", aliasTransferencia: null }` | 200, público y gratis |
| público | `{ costoInscripcion: 1000, aliasTransferencia: "a.b.c.d" }` | 400 en los dos (d5) |
| público | `{ visibilidad: "privado", costoInscripcion: 1000, aliasTransferencia: "a.b.c.d" }` | 200 |
| finalizado | cualquiera | 409 (existente, después del 403) |

## Contrato HTTP

### `POST /torneos` (ADMIN/SADMIN)
Campos nuevos, opcionales:

| Campo | Tipo | Validación DTO |
|---|---|---|
| `costoInscripcion` | `number \| null` | `@ValidateIf(v !== undefined && v !== null) @IsInt @Min(1) @Max(999_999_999)`; mensajes "Debe ser un entero" / "Debe ser entre 1 y 999.999.999" |
| `aliasTransferencia` | `string \| null` | `@Transform(blankToNull) @ValidateIf(v !== undefined && v !== null) @IsString @MaxLength(22) @Matches(TRANSFER_ALIAS_PATTERN)` |

Ejemplo:
```json
{ "nombre": "Copa Amigos", "deporteId": "…", "formato": "liga", "visibilidad": "privado",
  "cantidadRondas": 5, "costoInscripcion": 5000, "aliasTransferencia": "torneo.sprody.mp" }
```
Respuesta 201 (`toPublicTournament`): la de hoy más `"costoInscripcion": 5000, "aliasTransferencia": "torneo.sprody.mp"`. Un torneo gratis o público devuelve los dos en `null`.

### `PATCH /torneos/:torneoId` (organizador o SADMIN)
Los mismos dos campos con las mismas validaciones; `null` en el costo = pasar a gratis (d4). Cuenta como "al menos un campo" (`{ costoInscripcion: null }` solo es un body válido). Respuesta 200 con el torneo completo (incluye los dos campos).

### Errores (orden de evaluación, sin cambios en el orden actual)
| Código | Cuándo |
|---|---|
| 401 / 403 | sesión / rol (guards) |
| 400 | DTO: tipo, rango, formato, campos desconocidos |
| 404 | torneo inexistente (`PATCH`) |
| 403 | no es organizador ni SADMIN (`PATCH`) |
| 409 | torneo finalizado (`PATCH`) |
| 400 | `fieldErrors` + `entryFeeErrors` + deporte/plantilla, todo junto |
| 409 | bloqueos por uso (deporte, formato, rondas, premios, plantilla); el costo no tiene |

Ejemplo:
```json
{ "statusCode": 400, "message": "Datos inválidos",
  "errors": [{ "field": "aliasTransferencia", "message": "Es obligatorio si la inscripción tiene costo" }] }
```

### `GET /torneos` según quién lee (d7)
| Lector | Público | Privado no miembro | Privado miembro |
|---|---|---|---|
| Sin sesión (o token inválido / cambio de contraseña pendiente) | completa, `null`/`null` | reducida **sin** las claves **(d11)** | — |
| Con sesión, cualquier rol, no miembro | completa, `null`/`null` | reducida **con** `costoInscripcion` y `aliasTransferencia` **(d16)** | — |
| Organizador / supervisor / participante | completa | — | completa con los dos |
| SADMIN con `todos=true` | completa | completa | completa |
| SADMIN sin `todos=true` | igual que "con sesión" | reducida con los dos | completa |

Tarjeta reducida para un usuario con sesión:
```json
{ "id": "…", "nombre": "Copa Amigos", "deporteId": "…", "deporteNombre": "Fútbol",
  "visibilidad": "privado", "cantidadParticipantes": 8,
  "costoInscripcion": 5000, "aliasTransferencia": "torneo.sprody.mp" }
```
La misma tarjeta para un anónimo no tiene las dos últimas claves. Así el front distingue "gratis" (`null`) de "no te lo puedo mostrar" (clave ausente).

## Capas

### Dominio
- `src/domain/tournament/entry-fee.ts` (nuevo): `ENTRY_FEE_MIN = 1`, `ENTRY_FEE_MAX = 999_999_999`, `TRANSFER_ALIAS_MAX_LENGTH = 22`, `TRANSFER_ALIAS_PATTERN = /^(?:[A-Za-z0-9.-]{6,20}|[0-9]{22})$/`, `isValidEntryFee(n)`, `isValidTransferAlias(s)`. Sin dependencias.
- `iTournament.ts`: `entryFee: number | null`, `transferAlias: string | null`.
- `tournament.ts`: dos parámetros nuevos **al final** del constructor, después de `status`, con default `null` (no rompe los `new Tournament(...)` posicionales de specs y e2e); `with()` los copia.
- `tournament.model.ts`: `costo_inscripcion`, `alias_transferencia` (opcionales en el modelo para tolerar filas viejas en tests, `?? null` en `toTournament`) y en `toTournamentModel`.
- `tournament-search.ts`:
  - `TournamentCard` + `entryFee`, `transferAlias`.
  - `RestrictedTournamentCard` = el `Pick` actual + `payment?: { entryFee: number | null; transferAlias: string | null }`. Sin `payment` = el lector no lo puede ver.

### Aplicación
- `tournament-fields.ts`: `TournamentFields` + `entryFee`, `transferAlias`; `fieldErrors` valida formato si vienen con valor (defensa en profundidad, como hoy con nombre o rondas); nueva `entryFeeErrors(final, sent)` con las reglas del estado combinado.
- `create-tournament.ts`: `CreateTournamentCommand` suma `entryFee`/`transferAlias` opcionales; corre `entryFeeErrors` contra `{ visibility: command.visibility, entryFee ?? null, transferAlias ?? null }`; pasa los valores al constructor.
- `update-tournament.ts`: después de `assertIsOrganizer` e `isFinished` (respeta `permission-before-state`), arma el estado final con d4/d6, corre `entryFeeErrors` y suma al mismo `errors`; en `tournament.with(...)` incluye `entryFee`/`transferAlias` finales (d6 junto con `invitationToken: null`). No toca `usage()` (d8).
- `list-tournaments.ts` → `toListItem(card, fullAccess, actor)`: la rama reducida agrega `payment` solo si `actor !== null`. La rama completa deja pasar `entryFee`/`transferAlias` (miembros, públicos con `null`, o `todos=true`).

### Infraestructura
- `pg-tournament.repository.ts`:
  - `SEARCH_SQL`: `t.costo_inscripcion, t.alias_transferencia`; `CardRow` y `toCard` (`entryFee: row.costo_inscripcion === null ? null : Number(...)`).
  - `SELECT_BY_ID` y `SELECT_BY_INVITATION_TOKEN`: las dos columnas.
  - `INSERT` (`$16`, `$17`) y `UPDATE` (`costo_inscripcion = $15, alias_transferencia = $16`) dentro de la transacción que ya existe (el `UPDATE` ya corre con `FOR UPDATE` sobre `torneos`; no se agrega SQL suelto, así que `tournament-write-requires-lock` no cambia).
  - Si un `CHECK` nuevo falla (carrera entre dos `PATCH` que deja un estado imposible), el error de Postgres no se traduce: es un 500 que no debería pasar porque la aplicación ya valida; la base es la última barrera.

### HTTP
- DTOs: campos en `CreateTournamentDto` y `UpdateTournamentDto` (importan `TRANSFER_ALIAS_PATTERN` y los límites de `domain/tournament/entry-fee.ts`; `@ApiPropertyOptional({ nullable: true, minimum, maximum, maxLength: 22, pattern, example })`).
- `torneos.controller.ts`: mapea `dto.costoInscripcion → entryFee`, `dto.aliasTransferencia → transferAlias` en `crear` y `gestionar`; actualiza las descripciones de Swagger (`POST`, `PATCH`, `GET` con la tabla de visibilidad).
- `tournament.presenter.ts`: `PublicTournament` + `costoInscripcion`, `aliasTransferencia`.
- `tournament-page.presenter.ts`: `toFullCard` mapea los dos; `toRestrictedCard` los agrega con spread condicional solo si `card.payment` existe.
- Response DTOs (`tournament.response.dto.ts`, `RestrictedTournamentCardResponseDto` con `required: false`).
- Lint: `no-sensitive-in-presenter` no se toca. El alias no es un secreto (lo publica el organizador para que le transfieran); quién lo ve se decide en la aplicación, no en el presenter. `admin-presenter-scope` no aplica (no hay presenter admin nuevo).

### Base
`database/schema.sql`, en `CREATE TABLE torneos`:
```
costo_inscripcion integer,
alias_transferencia varchar(22),
CONSTRAINT torneos_costo_inscripcion_ck CHECK (costo_inscripcion IS NULL OR costo_inscripcion BETWEEN 1 AND 999999999),
CONSTRAINT torneos_alias_transferencia_ck CHECK (alias_transferencia IS NULL OR alias_transferencia ~ '^([A-Za-z0-9.-]{6,20}|[0-9]{22})$'),
CONSTRAINT torneos_inscripcion_completa_ck CHECK ((costo_inscripcion IS NULL) = (alias_transferencia IS NULL)),
CONSTRAINT torneos_inscripcion_privado_ck CHECK (visibilidad = 'privado' OR costo_inscripcion IS NULL)
```
más `COMMENT ON COLUMN` para las dos columnas ("NULL = gratis; solo torneos privados; informativo, sin seguimiento de pagos").

Migración `database/migrations/2026-11-29-inscripcion-torneo.sql`, con la cabecera y el estilo de `2026-11-28-catalogo-deportes-plantillas.sql`:
1. Cabecera: qué hace, uso con `psql -v ON_ERROR_STOP=1`, correrla con la API detenida y **antes** del deploy del back.
2. `BEGIN; SET LOCAL lock_timeout = '10s';`
3. `ALTER TABLE torneos ADD COLUMN IF NOT EXISTS costo_inscripcion integer;` y `… alias_transferencia varchar(22);`
4. `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '…') THEN ALTER TABLE torneos ADD CONSTRAINT … CHECK (…); END IF; … END $$;` para los cuatro `CHECK`.
5. `COMMENT ON COLUMN` (idempotente por naturaleza).
6. `COMMIT;`

No hay backfill: los existentes nacen en `NULL` (gratis) y cumplen los cuatro `CHECK`. El `ADD CONSTRAINT` recorre `torneos` bajo `ACCESS EXCLUSIVE`, tabla chica.

## `docs/endpoints-nuevos.md`
- Sección 1, `GET /torneos`: tarjeta reducida suma `costoInscripcion`/`aliasTransferencia` **solo con sesión**; tarjeta completa suma los dos; tabla de lectores.
- Sección 7, "Cambios en endpoints existentes" → `POST`/`PATCH /torneos`: los dos campos, rango, regex, recorte, juntos, solo privados, d4, d6, d8, errores y la tabla del `PATCH`.
- Sección 8, Despliegue: paso nuevo `2026-11-29-inscripcion-torneo.sql` después de la de catálogo; antes del back; el front puede salir después.

## Tests
- **Unit (dominio/aplicación):**
  - `entry-fee`: bordes 0/1/999999999/1000000000, decimal; alias 5/6/20/21 caracteres, 21/22/23 dígitos, espacio interno, `ñ`, `_`, mayúsculas.
  - `entryFeeErrors`: cada fila de la tabla del `PATCH` y los casos de `POST`.
  - `CreateTournament` / `UpdateTournament`: guarda y devuelve; d4; d6 (vacía costo, alias y token); d8 (con `usage` con participantes y jugados no da 409 ni llama `usage` si solo cambia el costo); errores juntos con los de plantilla; 403 antes que 409 antes que 400.
  - `ListTournaments.toListItem`: anónimo sin `payment`; con sesión con `payment`; miembro completa; SADMIN `todos=true` completa.
  - Presenters: claves exactas de `PublicTournament`, tarjeta completa, reducida con y sin `payment`.
  - DTOs: `"5000"` 400, `0` 400, `null` ok, alias recortado, `""` → `null`, 23 caracteres 400.
  - `tournament.model`: ida y vuelta con los dos campos.
- **e2e:**
  - `POST`/`PATCH /torneos`: 201/200 con los campos; cada 400 con su `field` y mensaje; d5, d4, d6.
  - `torneos-listado.e2e-spec.ts`: la tarjeta reducida anónima no tiene las claves; con sesión sí; miembro y `todos=true` completas.
  - `respuestas-publicas.e2e-spec.ts`: sembrar un privado con alias "contaminante" y verificar que ninguna respuesta anónima lo contiene.
- **pg:**
  - Correr `schema.sql` y después la migración **dos veces** (sin error, sin cambios; comparar columnas y `pg_constraint` contra `schema.sql`).
  - Migración sobre una base con torneos existentes: quedan en `NULL`.
  - Cada `CHECK` rechaza su caso por SQL directo (costo sin alias, alias sin costo, público con costo, costo 0, alias inválido).
  - `PgTournamentRepository`: `create`/`update`/`findById`/`findByInvitationToken`/`search` leen y escriben los dos campos; `update` a público con costo `null` pasa.
- `npm run lint`, `npm test`, `npm run test:e2e`, `npm run test:pg` en verde, sin `disable` nuevos.

---

## CONTRATO PARA EL FRONT (`../SprodyFront`, Next.js)

Referencia: `origin/main` (incluye el merge de `feature/inscripcion-gratis-o-costo`). Puede salir después del back.

### Tipos (`src/lib/types/torneos.ts`)
- `CrearTorneoPayload` y `ActualizarTorneoPayload`: `costoInscripcion?: number | null; aliasTransferencia?: string | null`.
- `TorneoCreadoResponse`: `costoInscripcion: number | null; aliasTransferencia: string | null`.
- `TorneoCardResponse`: `costoInscripcion?: number | null; aliasTransferencia?: string | null` (ausente = no se puede ver; `null` = gratis).
- `Torneo` (`src/data/torneos.ts`): `costoInscripcion?: number | null` (hoy `string` tipo `"$5.000"`). `calcularPozo` pasa a recibir `number | null | undefined`; `parsearMontoInscripcion` queda solo para mocks o se borra.

### Validación compartida (`src/lib/validaciones.ts`)
- `MAX_LONGITUD_ALIAS = 22` (hoy 50). `MAX_LONGITUD_COSTO` deja de usarse para el monto.
- `ALIAS_TRANSFERENCIA_REGEX = /^(?:[A-Za-z0-9.-]{6,20}|[0-9]{22})$/` (idéntica al back).
- `errorAliasTransferencia(valor): string` → `""` si `valor.trim()` cumple la regex; si está vacío, "Ingresá el alias o CBU/CVU."; si no, "Usá un alias de 6 a 20 letras, números, punto o guion, o un CBU/CVU de 22 dígitos."
- Monto: el `soloDigitos` del formulario (máx. 9 dígitos, sin ceros adelante) ya garantiza 1..999.999.999 cuando es > 0.

### Formulario nuevo torneo (`src/app/backoffice/torneos/nuevo/page.tsx`)
- Hoy `apiCrearTorneo` **no manda** monto ni alias. Mandar:
  - `privado` + "Con costo": `costoInscripcion: Number(montoInscripcion)` (número, no texto) y `aliasTransferencia: aliasTransferencia.trim()`.
  - `privado` + "Gratis" o `publico`: no mandar los campos (o `null`).
- Antes de enviar, con "Con costo": monto > 0 (ya está) y `errorAliasTransferencia` (nuevo), con `bo-field-error` + `aria-invalid` como el monto.
- Input del alias: `maxLength={22}`, `autoComplete="off"`, `spellCheck={false}`; hint "Alias (6 a 20 letras, números, punto o guion) o CBU/CVU de 22 dígitos."
- Errores 400 del back: `ApiError.datos.errors[]` → mostrar el `message` debajo del campo (`costoInscripcion` → monto, `aliasTransferencia` → alias); lo demás con `MensajeError` / `mensajeDeError`.

### Modal de edición (`src/app/backoffice/torneos/page.tsx`)
- `cargarTorneos` (`soloMisTorneos=true`, tarjeta completa): mapear `costoInscripcion`/`aliasTransferencia` reales (hoy `undefined` fijo).
- Reemplazar el input libre de costo por el **mismo selector Gratis / Con costo + monto numérico** del alta, precargado: con costo si `costoInscripcion !== null`.
- `handleGuardarEdicion` → `ActualizarTorneoPayload`:
  - privado + con costo: `costoInscripcion: number`, `aliasTransferencia: string` (validados igual que el alta);
  - privado + gratis: `costoInscripcion: null` (el back borra el alias, d4; no mandar alias);
  - cambio a público: no mandar costo ni alias (el back los vacía, d6). Avisar en el hint: "Al pasar a público se quitan el costo y el alias."
  - Opcional: mandar solo lo que cambió.
- Éxito: `toast.exito("Cambios guardados con éxito")` (ya está). Error: `useErrorModal` / `MensajeError` en el modal con `mensajeDeError(err)` y los errores por campo.

### Dónde se muestra (datos reales, no mocks)
Formato del monto: `$${costo.toLocaleString("es-AR")}`; `null` → "Gratis". Colores con variables CSS (`var(--carbon)`, `var(--suave-claro)`, etc.), sin hex sueltos; estilos en `globals.css` con las clases existentes (`jg-card-pago`, `jg-card-alias`, `modal-stat`).

| Lugar | Fuente | Qué mostrar |
|---|---|---|
| `TorneoCard` | tarjeta de `GET /torneos` adaptada | Privado con la clave presente: "Inscripción: $5.000 · Alias: …" o "Inscripción gratis". Clave ausente (anónimo): nada. `ocultarPago` se mantiene para invitado. |
| `JugadorTorneoDetalle` (aviso de inscripción) | la tarjeta del torneo encontrada en `apiListarTorneos` | Antes de "Unirme": monto y alias; botón "Copiar alias" con `navigator.clipboard` y `toast.exito("Alias copiado")` / `toast.error`. |
| `explorar` (modal) | `apiListarTorneos` | Stat "Inscripción" con el monto o "Gratis" y la línea del alias, solo si la clave viene. Hoy Explorar pide `tipo: "publico"` **(d12)**, así que en la práctica solo aplica si se listan privados. |
| `TorneoDetalle` (organizador) | tarjeta completa | `calcularPozo(costoInscripcion, participantes)` con el número. |
| `TorneoDetalleInvitado` | anónimo | Nada (el back no lo manda). |

- Los adaptadores `TorneoCardResponse → Torneo` (explorar, JugadorTorneoDetalle, backoffice) copian `costoInscripcion` y `aliasTransferencia` conservando la diferencia entre ausente y `null`.
- Sacar del flujo real los mocks `"$5.000"`, `"prueba.sprody.mp"`, etc. (quedan solo en datos de demo si se siguen usando).

### Criterios de aceptación (contra el back local :3000)
1. Crear privado con costo 5000 y alias válido → la tarjeta del organizador muestra "$5.000" y el alias.
2. Alias `"mi alias"` o de 5 caracteres → el front no envía y muestra el error; si se fuerza, el back responde 400 en `aliasTransferencia` y se muestra en el campo.
3. Editar a "Gratis" → `PATCH { costoInscripcion: null }`, la tarjeta muestra "Gratis" y sin alias.
4. Editar a público → costo y alias desaparecen.
5. Jugador logueado no miembro abre el detalle por link de invitación → ve monto y alias y puede copiar el alias.
6. Sin sesión → no aparece ni monto ni alias en ningún lado.

---

## DECISIONES d11–d16 (aprobadas con la recomendación, opción A)

- **d11. Anónimo: ¿claves ausentes o en `null`?** Ejemplo: un privado con costo listado sin sesión. A) no vienen `costoInscripcion` ni `aliasTransferencia`; B) vienen en `null`. Con B el front no puede distinguir "gratis" de "oculto" y mostraría "Gratis" a un anónimo en un torneo pago. **Aprobada: A.**
- **d12. ¿Explorar muestra torneos privados?** El back ya los devuelve (reducidos), pero el front pide `tipo=publico` y el alta dice "Los torneos privados no aparecen en Explorar". Entonces un jugador no miembro ve el costo solo si llega por el link de invitación (`JugadorTorneoDetalle`). A) dejar Explorar solo con públicos; B) listar también privados para que se vea su costo. **Aprobada: A** (respeta el texto que ya ve el organizador). Aviso: `JugadorTorneoDetalle` busca el torneo en los primeros 50 de `GET /torneos`; con muchos torneos puede no encontrarlo (riesgo previo, no de este cambio).
- **d13. ¿Mayúsculas del alias?** Ejemplo: el organizador escribe `TORNEO.Sprody.MP`. A) guardarlo tal cual; B) pasarlo a minúsculas. Para el banco da igual. **Aprobada: A** (se muestra como lo escribió).
- **d14. ¿Validar el dígito verificador del CBU/CVU?** Ejemplo: `0000003100010000000001` con un dígito mal tipeado pasa el formato pero no existe. A) solo formato (22 dígitos); B) validar los dos dígitos verificadores en back y front. B ataja errores de tipeo pero suma lógica en los dos repos. **Aprobada: A**, B queda como mejora si aparecen errores.
- **d15. ¿Alias solo con números?** Ejemplo: `123456` (6 dígitos). La regex aprobada lo acepta como alias. A) aceptarlo; B) exigir al menos una letra en la rama de alias. **Aprobada: A** (es la regex ya aprobada; restringir más puede rechazar alias reales).
- **d16. ¿"Con sesión" incluye ADMIN y SUPERVISOR?** d7 dice "jugador logueado". Ejemplo: otro organizador (ADMIN) lista y ve un privado ajeno. A) cualquier usuario con sesión ve monto y alias en la tarjeta reducida; B) solo rol JUGADOR. **Aprobada: A** (el dato ya lo puede ver cualquier jugador; ocultarlo a un ADMIN no protege nada y complica `toListItem`).
