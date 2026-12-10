# Endpoints nuevos: Sprody backend

Este documento resume los endpoints agregados y lo que hay que hacer para desplegarlos. Todo lo que figura acá está en `production` y `stage`. El detalle de cada endpoint (parámetros, respuestas y errores) está en Swagger.

**Gestores:** en este documento son el SADMIN, el organizador y los supervisores **de ese torneo**. El rol global SUPERVISOR no da permisos sobre torneos ajenos.

**Formato paginado:** `{ data: [...], meta: { page, limit, total, totalPages } }`.

**Errores comunes:**
- `400`: query o body inválido, o un UUID mal formado.
- `401`: hace falta sesión.
- `403`: no tenés permiso.
- `404`: el torneo, el partido o el participante no existe. Un partido de otro torneo también da 404.
- `409`: el estado no lo permite, por ejemplo un torneo finalizado o un plazo vencido. Algunos 409 traen además `motivo` para que el front los distinga sin comparar el texto: `torneo_finalizado` (todo 409 de torneo finalizado), y en `DELETE .../partidos/:partidoId` también `partido_jugado` y `con_pronosticos` (este último con `pronosticos: N`).
- `429`: se superó el límite de pedidos.

---

## 1. Listado y posiciones

### `GET /torneos`
Devuelve la grilla de torneos para "Explorar" y "Mis Torneos". Se puede llamar sin sesión.

| Query | Tipo | Default | Notas |
|---|---|---|---|
| `page` | int | 1 | 1 a 200 |
| `limit` | int | 12 | 1 a 50 |
| `busqueda` | string | | 3 a 100 caracteres. Busca en nombre y descripción. Si viene vacía, se ignora. |
| `deporteId` | uuid | | |
| `tipo` | `publico` \| `privado` | | |
| `soloMisTorneos` | `true` \| `false` | | Requiere sesión (si no, 401). Devuelve los torneos donde sos creador, supervisor o participante. |
| `todos` | `true` \| `false` | | Solo SADMIN: sin sesión da 401 y con otro rol da 403. Devuelve la tarjeta completa de todos los torneos. No se puede combinar con `soloMisTorneos` (400). |

- Los torneos privados en los que no sos miembro se muestran como **tarjeta reducida**: `id`, `nombre`, `deporteId`, `deporteNombre`, `visibilidad` y `cantidadParticipantes`. Para entrar hay que pedir ingreso.
- La tarjeta completa suma `descripcion`, `deporteNombre`, `cantidadParticipantes`, `estado`, `costoInscripcion` y `aliasTransferencia`.
- **Costo y alias de inscripción** (ver sección 7): quién los ve.

  | Lector | Público | Privado del que no es miembro | Privado del que es miembro |
  |---|---|---|---|
  | Sin sesión (o token inválido / vencido, o cambio de contraseña pendiente) | completa, `null`/`null` | reducida **sin** las dos claves | — |
  | Con sesión, cualquier rol (JUGADOR, ADMIN, SUPERVISOR, SADMIN sin `todos`) | completa, `null`/`null` | reducida **con** `costoInscripcion` y `aliasTransferencia` | — |
  | Organizador, supervisor o participante del torneo | completa | — | completa con los dos |
  | SADMIN con `todos=true` | completa | completa | completa |

  Clave **ausente** = no se puede ver; `null` = gratis. Ejemplo de tarjeta reducida con sesión:
  ```json
  { "id": "…", "nombre": "Copa Amigos", "deporteId": "…", "deporteNombre": "Fútbol",
    "visibilidad": "privado", "cantidadParticipantes": 8,
    "costoInscripcion": 5000, "aliasTransferencia": "torneo.sprody.mp" }
  ```
- Orden: del más nuevo al más viejo.
- Límite: 60 pedidos por minuto por IP.
- Caché: `Cache-Control: private, no-cache` y `Vary: Origin, Authorization, Cookie`. La respuesta depende de la sesión (con sesión la tarjeta reducida trae el alias): ningún proxy la guarda y el navegador revalida siempre, así que la de un usuario logueado no se le muestra a un anónimo en el mismo navegador. Lo mismo en las otras rutas que se pueden llamar con o sin sesión (posiciones, equipos y fixture).

### `GET /torneos/:torneoId/posiciones`
Devuelve la tabla de posiciones.

| Query | Tipo | Default | Notas |
|---|---|---|---|
| `page` | int | 1 | 1 a 200 |
| `limit` | int | 20 | 1 a 100 |
| `busqueda` | string | | 3 a 100 caracteres. Busca en nombre, apellido o "nombre apellido". Los gestores además pueden buscar por **email exacto**. |

- **Quién puede verla:** en un torneo público, cualquiera. En uno privado, los miembros y el SADMIN; el resto recibe 403.
- **Cada fila trae:** `posicion`, `usuario { id, nombre, apellido }`, `puntos`, `aciertosExactos`, `aciertosGanador` (incluye los exactos), `pronosticosEvaluados` y `recibePremio`.
- **Orden:** puntos, después aciertos exactos y después quién cargó antes su primer pronóstico. Los empates comparten puesto (1, 1, 3).
- **Premios:** si hay empate en el último puesto premiado, todos los empatados reciben premio.
- **Búsqueda:** el usuario que buscás aparece con su posición real.
- **Email:** nunca se devuelve.
- **Origen:** el ranking se lee de la tabla `posiciones`, que se actualiza al cargar cada resultado.

---

## 2. Fixture, pronósticos y resultados

### Fixture

| Método | Ruta | Quién | Qué hace |
|---|---|---|---|
| POST | `/torneos/:torneoId/equipos` | Gestores | Agrega un equipo al torneo. Body: `{ nombre }`. |
| DELETE | `/torneos/:torneoId/equipos/:equipoId` | Gestores | Quita un equipo del torneo (204). Si juega algún partido: 409 `{ motivo: "equipo_con_partidos", partidos: N }`; hay que eliminar o editar esos partidos antes. Torneo finalizado: 409 `torneo_finalizado`. |
| GET | `/torneos/:torneoId/equipos` | Gestores | Lista los equipos del torneo. Son los ids que se usan para crear partidos. |
| POST | `/torneos/:torneoId/rondas/:numero/partidos` | Gestores | Crea un partido. Body: `{ localId, visitanteId, fecha? }`. Un equipo no puede jugar dos veces en la misma ronda (409). |
| PATCH | `/torneos/:torneoId/partidos/:partidoId` | Gestores | Edita la fecha o los equipos. Solo se puede si el partido está pendiente y no tiene pronósticos; si no, 409. |
| GET | `/torneos/:torneoId/partidos?jornada=N` | Los mismos que pueden ver las posiciones | Devuelve todos los partidos de la jornada. `meta` trae `jornada`, `totalJornadas` y `jornadas[]` para armar el selector ◀ Fecha N ▶. Sin `jornada` devuelve la primera fecha con partidos pendientes. |
| DELETE | `/torneos/:torneoId/partidos/:partidoId?borrarPronosticos=` | Gestores | Elimina un partido pendiente. Con pronósticos responde 409 (`motivo: "con_pronosticos"`, `pronosticos: N`) salvo `borrarPronosticos=true`, que los borra y recalcula posiciones. Jugado (`partido_jugado`) o torneo finalizado (`torneo_finalizado`): 409. 204 sin cuerpo. |

- La fecha no se borra aunque quede sin partidos: `meta.jornadas` la sigue listando con `partidos: 0` y se le pueden volver a agregar partidos.
- Cada eliminación queda en el log del servidor como una línea JSON `partido_eliminado` (torneo, partido, fecha, equipos, pronósticos borrados, quién y cuándo).

### Pronósticos

| Método | Ruta | Quién | Qué hace |
|---|---|---|---|
| PUT | `/torneos/:torneoId/partidos/:partidoId/pronostico` | Participante. Un supervisor del torneo puede cargarlo en nombre de un participante, enviando `usuarioId`. | Crea o edita un pronóstico. Body: `{ marcadorLocal, marcadorVisitante, usuarioId? }`, con marcadores de 0 a 99. Repetir el mismo pedido no cambia nada. |
| PUT | `/torneos/:torneoId/pronosticos` | Participante | Carga varios pronósticos a la vez, hasta 50, sin partidos repetidos. Si uno falla, no se guarda ninguno, y la respuesta trae `detalles` con `partidoId` y el motivo. |
| GET | `/torneos/:torneoId/pronosticos/mios?jornada=N` | Participante | Devuelve todos los partidos de la jornada con tu pronóstico (o `null`), y si cada uno está `cerrado` y cuándo cierra (`cierraEn`). |

- **Plazo:** el pronóstico cierra con lo que llegue primero entre la fecha del partido y la fecha límite del torneo. Se usa el reloj de la base de datos. Si no hay ninguna de las dos fechas, se puede pronosticar hasta que el partido se juega.
- **Después del cierre**, o con el partido ya jugado, responde 409.
- **Privacidad:** nunca se devuelven pronósticos de otros jugadores.

### Resultados

| Método | Ruta | Quién | Qué hace |
|---|---|---|---|
| PATCH | `/torneos/:torneoId/partidos/:partidoId/resultado` | Gestores | Carga o corrige un resultado. Body: `{ marcadorLocal, marcadorVisitante }`. |

En una sola transacción guarda el marcador, calcula los puntos de cada pronóstico con las reglas del torneo y recalcula `posiciones`.

Responde 409 en estos casos:
- todavía no llegó la fecha del partido;
- el partido no tiene fecha y la fecha límite del torneo no venció.

Además, guarda quién cargó el resultado y cuándo.

**Puntos:**
- Si acertás el resultado exacto, sumás los puntos de `resultado_exacto`.
- Si no es exacto pero acertás ganador o empate, sumás los de `acierto_ganador`.
- No se acumulan.

---

## 3. Participantes y cierre del torneo

| Método | Ruta | Quién | Qué hace |
|---|---|---|---|
| GET | `/torneos/:torneoId/participantes` | Gestores. Un participante recibe 403. | Listado paginado (`page`, `limit` con default 20 y máximo 100, `busqueda`). La búsqueda es por nombre, apellido o **parte del email**. Cada fila trae `usuario { id, nombre, apellido, email }`, `fechaAlta`, `puntos`, `puesto`, `esOrganizador` y `esSupervisor`. Orden: el alta más reciente primero. |
| DELETE | `/torneos/:torneoId/participantes/me` | Participante | Abandona el torneo, solo antes de que se juegue el primer partido; si no, 409. El organizador no puede abandonar (409). **Puede volver a entrar.** |
| DELETE | `/torneos/:torneoId/participantes/:usuarioId` | Organizador o SADMIN. Un supervisor recibe 403. | **Expulsa** al participante y responde 204. Recalcula puestos y premios. Los pronósticos se conservan, pero el expulsado no puede volver a entrar (409). Al organizador no se lo puede expulsar (409). |
| PATCH | `/torneos/:torneoId/finalizar` | Organizador o SADMIN | Cierra el torneo y responde 204. Responde 409 si quedan partidos pendientes o si ya estaba finalizado. Rechaza las solicitudes pendientes y **no se puede reabrir**. Se puede finalizar un torneo sin partidos. |

**Torneo finalizado:** todas las escrituras sobre el torneo responden 409. Eso incluye:
- unirse y crear o aceptar solicitudes;
- invitaciones;
- supervisores;
- edición del torneo;
- fixture;
- pronósticos y resultados;
- bajas.

---

## 4. Solicitudes de ingreso paginadas

> **Cambio que rompe compatibilidad:** la respuesta pasó de un array de solicitudes a `{ data, meta }`. El front tiene que leer `res.data` y paginar con `meta`. Hoy no se encontró ninguna llamada a este endpoint en `SprodyFront`.

### `GET /torneos/:torneoId/solicitudes`
Bandeja de solicitudes de ingreso del backoffice. Solo gestores: un jugador o un ADMIN que no gestiona ese torneo recibe 403.

| Query | Tipo | Default | Notas |
|---|---|---|---|
| `page` | int | 1 | 1 a 200 |
| `limit` | int | 10 | 1 a 50 |
| `estado` | `pendiente` \| `aceptada` \| `rechazada` | | **No hay filtro por defecto:** sin `estado` devuelve todas. Para la bandeja de pendientes, enviar `estado=pendiente`. |
| `busqueda` | string | | 3 a 100 caracteres. Busca en nombre, apellido, "nombre apellido" o **parte del email** del solicitante. Si viene vacía, se ignora. |

- **Cada solicitud trae:** `id`, `torneoId`, `usuarioId`, `estado`, `solicitadaEn`, `resueltaEn`, `resueltaPor` (id de quien la resolvió) y `solicitante { id, nombre, apellido, email }`.
- **Orden:** de la más vieja a la más nueva (FIFO); si dos tienen la misma fecha, por id.
- **Página fuera de rango:** responde 200 con `data` vacío y el `total` real.
- **Límite:** 60 pedidos por minuto por IP.
- Aceptar, rechazar y unirse siguen respondiendo igual que antes, sin email.

Ejemplo: `GET /torneos/:torneoId/solicitudes?page=1&limit=10&estado=pendiente`

```json
{
  "data": [
    {
      "id": "…",
      "torneoId": "…",
      "usuarioId": "…",
      "estado": "pendiente",
      "solicitadaEn": "2026-11-26T12:00:00.000Z",
      "resueltaEn": null,
      "resueltaPor": null,
      "solicitante": { "id": "…", "nombre": "Ana", "apellido": "Pérez", "email": "ana@example.com" }
    }
  ],
  "meta": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 }
}
```

---

## 5. Buscador general de usuarios

### `GET /usuarios`
Busca un usuario registrado, por ejemplo para asignarlo como supervisor: `POST /torneos/:torneoId/supervisores` recibe su `id`. Solo ADMIN y SADMIN; el resto recibe 403.

| Query | Tipo | Default | Notas |
|---|---|---|---|
| `busqueda` | string | | **Obligatoria**, 3 a 100 caracteres. Vacía da 400. |
| `limit` | int | 10 | 1 a 20. Para ADMIN se recorta a 10 sin error. |

- **Respuesta:** `{ items, limit, hayMas }`. No hay paginado ni total: si `hayMas` es `true`, hay que afinar la búsqueda.
- **El usuario que busca nunca aparece** en los resultados.
- **Límite:** 30 búsquedas por minuto y 300 por día, **por usuario** (no por IP). El front debería esperar unos 300 ms entre teclas antes de buscar.
- **ADMIN no puede buscar solo por apellido:** "Pérez" no encuentra a "Juan Pérez"; hay que empezar por el nombre.
- **Auditoría:** las búsquedas de ADMIN quedan en el log (`UserSearchAudit`) con usuario, largo del texto y cantidad de resultados, nunca el texto buscado.

Cada rol busca y ve cosas distintas, para que un ADMIN (cualquier organizador) no pueda juntar los emails de la plataforma:

| | SADMIN | ADMIN |
|---|---|---|
| Cómo busca | Cualquier parte del email, nombre, apellido o "nombre apellido" | Email completo (sin distinguir mayúsculas) o comienzo de "nombre apellido" (ej. `Juan Pé`) |
| Qué ve | `id`, `nombre`, `apellido`, `email`, `roles`, `activo`, `supervisaTorneoId` | `id`, `nombre`, `apellido` y `email` solo si buscó el email completo (si no, `null`) |
| Usuarios inactivos | Aparecen | No aparecen |
| `limit` máximo | 20 | 10 |

**Orden:** email exacto, email que empieza con el texto (solo SADMIN), nombre o apellido que empieza con el texto y, al final, el resto.

---

## 6. Catálogo de deportes y plantillas de puntuación

> **Todavía no está en `production` ni en `stage`:** se despliega junto con el front adaptado (ver "Despliegue"). Cambio de openspec: `catalogo-deportes-plantillas`.

Cada plantilla pertenece a **un deporte** y es **del sistema** (la ve y la usa cualquier organizador) o **personalizada** de un organizador (solo la ve y la usa ese organizador). Por defecto cada deporte trae dos plantillas del sistema: **Clásica** (3 puntos por resultado exacto, 1 por acertar ganador o empate) y **Exacta** (5 y 1). El ABM de plantillas personalizadas llega en un cambio siguiente (`plantillas-personalizadas`).

### `GET /deportes`
Pública (no requiere sesión). Deportes activos, ordenados por nombre, sin paginado.

- **Respuesta:** `[{ id, nombre, tipoMarcador }]`, con `tipoMarcador` = `goles` | `puntos` | `sets`.
- **Límite:** 60 pedidos por minuto por IP (429).
- **Cache:** `Cache-Control: public, max-age=300`.

### `GET /plantillas`
Solo ADMIN y SADMIN (401 sin sesión, 403 para JUGADOR o SUPERVISOR). Plantillas activas de deportes activos, sin paginado.

| Query | Tipo | Notas |
|---|---|---|
| `deporteId` | uuid | Opcional. Mal formado da 400; inexistente o inactivo da `[]`. Cualquier otro parámetro da 400. |

- **Respuesta:** `[{ id, deporteId, nombre, descripcion, tipo, organizadorId, reglas: { resultadoExacto, aciertoGanador } }]`. `tipo` es `sistema` o `personalizada`; `organizadorId` es `null` en las del sistema. Una regla que la plantilla no tiene vale 0.
- **Qué ve cada uno:**

  | Rol | Ve |
  |---|---|
  | ADMIN | Las del sistema y **sus** personalizadas. **Nunca** las personalizadas de otro organizador. |
  | SADMIN | Todas: las del sistema y las personalizadas de cualquier organizador. |

- **Orden:** por deporte, primero las del sistema y después por nombre.
- **Límite:** 60 pedidos por minuto por usuario (429).
- **Cache:** `Cache-Control: private, no-cache` y `Vary: Origin, Authorization, Cookie` (el `@Header` reemplaza el `Vary: Origin` de CORS, por eso se repite): la lista depende de quién la pide, así que el navegador revalida siempre (ETag) y nunca reusa la respuesta de otra sesión.

### Cambios en `POST /torneos` y `PATCH /torneos/:torneoId`
`plantillaId` tiene que ser una plantilla **activa**, **del deporte del torneo** y **del sistema o del organizador del torneo**:

| Caso | Respuesta |
|---|---|
| Inexistente, inactiva o **personalizada de otro organizador** | 400 en `plantillaId`: "La plantilla no existe o no está disponible". Es el mismo mensaje en los tres casos, para no confirmar que existe una plantilla ajena. |
| De otro deporte | 400 en `plantillaId`: "La plantilla no corresponde al deporte del torneo". |
| `deporteId` inválido | 400 en `deporteId` (no se informa además "de otro deporte"). |

- **El organizador es el dueño del torneo:** en el `POST`, quien lo crea; en el `PATCH`, el organizador del torneo. Si un SADMIN edita un torneo ajeno, puede elegir una plantilla del dueño del torneo pero no una suya.
- **`PATCH` acepta `plantillaId`** (nuevo):
  - cambia la plantilla y **re-copia sus reglas** al torneo;
  - solo mientras **no haya partidos jugados** (409);
  - la misma plantilla que ya tiene no hace nada (tampoco da 409);
  - `null` deja el torneo sin plantilla y sin reglas.
- **`PATCH` que cambia el deporte** sin mandar `plantillaId`, con la plantilla actual de otro deporte: 400 en `plantillaId` ("La plantilla del torneo es de otro deporte: elegí una del nuevo deporte"). Hay que mandar una plantilla del deporte nuevo (o `null`).
- **Torneos existentes:** no se re-validan. Uno cuya plantilla quedó de otro deporte se sigue editando normalmente mientras no se cambie el deporte ni la plantilla; sus reglas no cambian.
- La base valida lo mismo con un trigger (`fn_validar_torneo`).
- **`GET /torneos`** (cambio de la revisión de seguridad): si la plantilla del torneo es **personalizada**, `plantillaId` sale en `null` para todos salvo el organizador del torneo y un SADMIN. Así otro organizador (o un participante) no ve qué plantilla propia usa ese organizador. Las del sistema se siguen mostrando.

### Regla para el front: selects siempre dinámicos
Los selects de **deporte** y **plantilla** se llenan **siempre** desde la API:
- **Deporte:** `GET /deportes`.
- **Plantilla:** `GET /plantillas?deporteId=<deporte elegido>`. Se vuelve a pedir cada vez que cambia el deporte.
- Se muestra `nombre` y se envía `id`. Se puede agrupar por `tipo` ("Del sistema" / "Mis plantillas") y mostrar los puntos de `reglas`.
- **Prohibido:** ids fijos, mapas nombre → id (por ejemplo `DEPORTES_MAP`), `plantillaId` fijo, nombres hardcodeados (ni "Fútbol" ni "Clásica") y suponer cuántas opciones hay. Los ids los genera la base y **son distintos en cada ambiente**.
- La lista puede venir **vacía** (el torneo se crea sin `plantillaId`), con **una** opción o con **muchas**. El front tiene que funcionar en los tres casos.
- **Valor por defecto** del select de plantilla: la primera del sistema que devuelve la API (el orden lo fija el back).
- La opción "Por fase" se saca del front: no existe como plantilla.

---

## 7. Cambios en endpoints existentes
- **`POST /torneos` y `PATCH /torneos/:torneoId`:**
  - nuevo campo `descripcion`, opcional, de hasta 500 caracteres; si viene vacío se guarda como `null`;
  - `nombre` y `descripcion` rechazan caracteres de control;
  - una vez que hay partidos jugados, no se pueden cambiar las reglas ni los premios (409).
- **`POST /torneos` y `PATCH /torneos/:torneoId`: inscripción (costo y alias de transferencia).** Informativa: no hay seguimiento de pagos.
  - `costoInscripcion`: `number | null`, entero de **1 a 999.999.999** (pesos, sin centavos). `null` (o no enviarlo en el alta) = gratis. `0`, negativos, decimales y textos (`"5000"`) dan 400 ("Debe ser un entero" / "Debe ser entre 1 y 999.999.999").
  - `aliasTransferencia`: `string | null`, máximo 22 caracteres, con la regex `^(?:[A-Za-z0-9.-]{6,20}|[0-9]{22})$`: alias BCRA de 6 a 20 letras ASCII (sin `ñ` ni tildes), números, punto o guion, **o** CBU/CVU de exactamente 22 dígitos (solo formato, sin dígito verificador). Se recortan los espacios de los extremos; `""` o solo espacios = `null`. Se guarda tal cual (no se pasa a minúsculas). Error: "Debe ser un alias (6 a 20 letras, números, punto o guion) o un CBU/CVU de 22 dígitos".
  - **Van juntos**, sobre el estado final (lo actual más lo enviado): costo sin alias → 400 en `aliasTransferencia` ("Es obligatorio si la inscripción tiene costo"); alias sin costo → 400 en `costoInscripcion` ("Es obligatorio si se indica un alias de transferencia").
  - **Solo privados:** si el torneo es (o queda, por el mismo `PATCH`) público, 400 "Solo para torneos privados" en cada campo enviado **con valor**. Mandar `null` en un público no es error.
  - `PATCH` con `costoInscripcion: null` pasa a gratis y **vacía también el alias** (no hace falta mandarlo; mandarlo con valor da 400). `{ "costoInscripcion": null }` solo es un body válido.
  - Pasar de privado a público **vacía costo y alias** (igual que el link de invitación).
  - Se pueden cambiar aunque haya participantes, equipos o partidos jugados (no hay 409 por uso).
  - **Dos `PATCH` en paralelo:** si mientras se editaba otro `PATCH` cambió la visibilidad, el costo o el alias, responde 409 ("El torneo cambió mientras lo editabas (visibilidad o inscripción): recargalo y volvé a intentar") en vez de pisarlo con los datos viejos. Un `PATCH` que no cambia la visibilidad conserva el link de invitación vigente (no revive uno reemplazado en paralelo).
  - Orden de errores: 401/403 de rol → 400 del DTO → 404 → 403 (no organizador ni SADMIN) → 409 (finalizado) → 400 de reglas (juntos con los de deporte y plantilla) → 409 de uso.
  - Respuesta (201 / 200): el torneo con `costoInscripcion` y `aliasTransferencia` (`null`/`null` si es gratis o público).

  | Estado actual | Body del `PATCH` | Resultado |
  |---|---|---|
  | privado, gratis | `{ costoInscripcion: 3000, aliasTransferencia: "a.b.c.d" }` | 200, con costo |
  | privado, gratis | `{ costoInscripcion: 3000 }` | 400 `aliasTransferencia` |
  | privado, gratis | `{ aliasTransferencia: "a.b.c.d" }` | 400 `costoInscripcion` |
  | privado, 5000 | `{ costoInscripcion: 8000 }` | 200, alias igual |
  | privado, 5000 | `{ aliasTransferencia: "nuevo.alias" }` | 200 |
  | privado, 5000 | `{ costoInscripcion: null }` | 200, gratis, alias `null` |
  | privado, 5000 | `{ aliasTransferencia: null }` | 400 `aliasTransferencia` |
  | privado, 5000 | `{ costoInscripcion: null, aliasTransferencia: "x.y.z.w" }` | 400 `costoInscripcion` |
  | privado, 5000 | `{ visibilidad: "publico" }` | 200, público, costo/alias/link `null` |
  | privado, 5000 | `{ visibilidad: "publico", costoInscripcion: 5000 }` | 400 `costoInscripcion` "Solo para torneos privados" |
  | privado, 5000 | `{ visibilidad: "publico", costoInscripcion: null }` (o `aliasTransferencia: null`) | 200, público y gratis |
  | público | `{ costoInscripcion: 1000, aliasTransferencia: "a.b.c.d" }` | 400 en los dos |
  | público | `{ visibilidad: "privado", costoInscripcion: 1000, aliasTransferencia: "a.b.c.d" }` | 200 |
  | finalizado | cualquiera | 409 (después del 403) |
- **Respuestas de torneo:** incluyen `estado`, que puede ser `activo` o `finalizado`, y `costoInscripcion`/`aliasTransferencia`.
- **Supervisores (`GET`):** el email se devuelve solo a los gestores.
- **Auth:** las contraseñas aceptan hasta 128 caracteres. Límites de pedidos por minuto:

  | Endpoint | Límite |
  |---|---|
  | login | 10 |
  | registro | 5 |
  | refresh | 30 |
  | recuperar y cambiar contraseña | 5 |
- **Toda la API:** límite global de 120 pedidos por minuto. Cuenta **por usuario** cuando hay sesión y por IP cuando no (login, registro y listados públicos). Varios usuarios detrás de la misma IP tienen cupos separados, y cambiar de IP no reinicia el cupo de un usuario.
- **Sin sesión en una ruta protegida:** responde 401 antes de contar el límite.

## 8. Despliegue
1. Instalar las dependencias. Se agregó `@nestjs/throttler`.
2. Correr las migraciones **en este orden y con la API detenida**:
   1. `database/migrations/2026-11-20-listar-torneos.sql`
   2. `database/migrations/2026-11-25-pronosticos.sql`
   3. `database/migrations/2026-11-25-participantes.sql`
   4. `database/migrations/2026-11-26-solicitudes-paginado.sql`
   5. `database/migrations/2026-11-27-buscador-usuarios.sql`
   6. `database/migrations/2026-11-28-catalogo-deportes-plantillas.sql` (catálogo, sección 6). Correrla **antes del deploy** del back. Qué hace:
      - Agrega a `plantillas_puntuacion` el deporte (`deporte_id`, obligatorio) y el dueño (`organizador_id`; vacío = del sistema). **Todas las plantillas existentes quedan del sistema.**
      - A cada plantilla existente le asigna el deporte de los torneos que la usan; si la usan torneos de varios deportes, el que tiene más torneos.
      - **Aborta sin aplicar nada** si una plantilla existente no la usa ningún torneo, o si dos quedarían con el mismo nombre en un deporte. El mensaje dice cuáles: asignarles el deporte (o renombrarlas) a mano y volver a correrla.
      - Avisa con un `NOTICE` cuántos torneos tienen una plantilla de otro deporte. No los toca.
      - Carga por nombre Fútbol, Pádel, Básquet y Tenis, cada uno con Clásica (3/1) y Exacta (5/1). Los ids los genera la base. Volver a correrla no duplica, no reactiva lo dado de baja y no pisa puntos ni descripciones. Un deporte cargado con otro nombre (por ejemplo "Futbol" sin tilde) no se reconoce: queda junto a "Fútbol".
   - **El front queda roto hasta adaptarse:** los UUID hardcodeados no existen en una base nueva o recién sembrada, así que `POST /torneos` responde 400. Desplegar back y front juntos.
   7. `database/migrations/2026-11-29-inscripcion-torneo.sql` (inscripción, sección 7). Correrla **antes del deploy** del back (el back nuevo selecciona las columnas). Agrega `torneos.costo_inscripcion` y `torneos.alias_transferencia` con sus cuatro `CHECK`; los torneos existentes quedan gratis (`NULL`). Es idempotente. **El front puede salir después:** los campos son nuevos y opcionales. **Rollback:** no volver al back anterior con las columnas puestas si hay torneos con costo (el back viejo no las conoce: pasar uno de esos a público choca con `torneos_inscripcion_privado_ck` y responde 500). Primero revertir la base con el bloque "Rollback" de la cabecera de la migración (borra costos y alias cargados) y después el back.
3. Eliminar partido (`DELETE /torneos/:torneoId/partidos/:partidoId`): sin migración. El front puede desplegarse después.
4. Variables de entorno nuevas:
   - `DB_STATEMENT_TIMEOUT_MS`: tiempo máximo por consulta. Default 5000.
   - `TRUST_PROXY`: cantidad de saltos o IPs del proxy. Si no hay proxy, dejarla vacía. **No acepta `true`.**

## 9. Pendientes de las peticiones
Ninguno: las 6 peticiones están implementadas.

## ABM de deportes (ADMIN y SADMIN)

Sin migración: usa la tabla `deportes` existente (baja lógica con `activo`). `GET /deportes` (público) no cambia.

| Método | Ruta | Respuesta | Errores |
|---|---|---|---|
| GET | `/deportes/admin` | `[{ id, nombre, tipoMarcador, activo }]`, incluye bajas | 401, 403 |
| POST | `/deportes` `{ nombre, tipoMarcador }` | 201 con el deporte | 400, 409 nombre repetido |
| PATCH | `/deportes/:id` `{ nombre?, tipoMarcador?, activo? }` | 200 con el deporte (`activo: true` reactiva) | 400, 404, 409 nombre repetido o marcador de un deporte usado por torneos |
| DELETE | `/deportes/:id` | 204, baja lógica idempotente | 400, 404 |
