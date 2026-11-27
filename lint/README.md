# Reglas de lint de Sprody

`npm run lint` corre `oxlint -c oxlint.json src/ test/`. Ojo: oxlint solo busca `.oxlintrc.json`
por su cuenta; sin `-c oxlint.json` la configuración de este repo **no se aplicaba**.

Cada regla nace de un hallazgo de una revisión de seguridad. La idea es que el error se repita
una sola vez: después lo frena el lint.

## Reglas propias (`lint/sprody-plugin.mjs`)

### `sprody/no-sql-interpolation`
**Qué marca:** un template literal con SQL (`SELECT ... FROM`, `UPDATE ... SET`, etc.) que tiene `${...}`.
**Qué previene:** inyección SQL. Si lo que se interpola viene del usuario, puede cambiar la consulta.
**Cómo cumplirla:** los valores van siempre como parámetros `$1, $2...`. Si hace falta elegir entre
consultas, escribí varias constantes literales (ver `SELECT_BY_ID` / `SELECT_BY_INVITATION_TOKEN`).
Si interpolás una constante de columnas del mismo archivo, desactivala en esa línea con la
justificación: `// oxlint-disable-next-line sprody/no-sql-interpolation -- constante ...`.

### `sprody/no-sensitive-in-presenter`
**Qué marca:** `invitationToken`, `token_invitacion`, `email`, `passwordHash`, `password_hash`
dentro de un `*presenter.ts`.
**Qué previene:** fuga de datos. El presenter define qué sale por la API; un token de invitación
expuesto deja entrar a un torneo privado y un email expuesto es dato personal.
**Excepción por nombre de archivo:** el `email` está permitido en los `*-admin.presenter.ts`, que son
los presenters de backoffice (participantes, solicitudes, supervisores, roles de usuario). Los demás
campos sensibles siguen prohibidos también ahí. La regla `admin-presenter-scope` se encarga de que
esos presenters solo se usen en handlers con `@Roles`.
**Cómo cumplirla:** no devolver esos campos. Si el email lo ven solo gestores, el presenter va en un
`*-admin.presenter.ts`. Si lo ve el propio usuario (su sesión en `auth.presenter.ts`), no es un
presenter de administración: se desactiva la regla en la línea explicando quién lo ve y por qué.

### `sprody/admin-presenter-scope`
**Qué marca:**
- importar un `*-admin.presenter` fuera de un `*.controller.ts` (por ejemplo, desde un service o un
  caso de uso);
- usar una función de un `*-admin.presenter` dentro de un handler que no tenga `@Roles(...)`.

**Qué previene:** que un presenter que devuelve emails termine en una ruta pública o sin control de
roles por reutilizarlo. El `@Roles` es la primera barrera; la segunda es el `assertCanManage` (o
equivalente) del caso de uso, que el lint no puede ver y se cubre con tests.
**Limitación:** solo mira llamadas directas por nombre importado. No detecta el presenter si se pasa
como callback (`items.map(toAdminX)`) dentro de un handler sin `@Roles`.

### `sprody/bounded-dto-fields`
**Qué marca en un `*.dto.ts`:**
- `page`/`limit`/`pagina`/`offset` con `@IsInt` sin `@Max`;
- `@IsString` sin `@MaxLength` (salvo `@IsIn`);
- `@IsBoolean` sin `@Transform(strictBoolean)`.

**Qué previene:**
- DoS: sin tope, alguien pide `limit=1000000` o manda una contraseña de megabytes que argon2 procesa entera.
- Booleanos mal parseados: con conversión implícita `"false"` se vuelve `true`.

## `sprody/route-requires-throttle`
**Qué marca:** una ruta HTTP anónima sin `@Throttle(...)` ni `@SkipThrottle()`, en el método o en la clase. Anónima quiere decir con `@Public()` en el método o en la clase, o con `@OptionalAuth()`. Reemplaza a la regla anterior `optional-auth-requires-throttle`, que solo miraba `@OptionalAuth`.

**Qué previene:** rutas abiertas a cualquiera sin un límite pensado para ellas. Login, registro y recuperación de contraseña sin límite permiten probar contraseñas por fuerza bruta o mandar emails en masa. Una consulta pesada sin límite permite saturar la base.

**Por qué solo las rutas anónimas:** el `ThrottlerGuard` es global (`APP_GUARD` en `app.module.ts`, 120 pedidos por minuto por IP), así que toda ruta ya tiene un límite. Ese default está pensado para usuarios logueados. Una ruta anónima tiene que decidir su propio límite, o declarar con `@SkipThrottle()` que no lo necesita, como el health check. Exigir `@Throttle` en todas las rutas agregaría ruido sin sumar seguridad. Recordá configurar `TRUST_PROXY` si hay un proxy delante.

## `sprody/no-local-throttler-guard`
**Qué marca:** `@UseGuards(ThrottlerGuard)` o `@UseGuards(UserThrottlerGuard)`.

**Qué previene:** el guard ya es global (`UserThrottlerGuard` como `APP_GUARD` en `AuthModule`, que cuenta por usuario con sesión y por IP sin ella). Repetirlo en una ruta hace que cada pedido cuente dos veces, y el límite real queda en la mitad del declarado.

## `sprody/tournament-write-requires-lock`
**Qué marca:** en `src/infrastructure/persistence/` (salvo `standings-writer.ts` y los specs), un `*.query(sql)` que hace `INSERT`, `UPDATE` o `DELETE` sobre `torneos`, `torneo_*`, `rondas`, `partidos`, `pronosticos` o `posiciones`, dentro de un método o función que no llama a `lockTournament` ni toma `FROM torneos WHERE id = $1 FOR [NO KEY] UPDATE`. Reconoce el SQL escrito en la llamada o en una constante del módulo.

**Qué previene:** escrituras que se saltean el mutex por torneo y el bloqueo de torneo finalizado. Así aparecieron asignar o quitar supervisores, regenerar el link de invitación y crear solicitudes en un torneo ya cerrado, y una solicitud que se colaba entre el chequeo de "finalizado" y la finalización en paralelo (check-then-act fuera del lock).

**Excepción documentada:** `PgTournamentRepository.create()`, porque el torneo se está creando en esa misma transacción. Está desactivada con un bloque `oxlint-disable`/`oxlint-enable` y su justificación.

**Limitaciones:** no ve funciones flecha declaradas a nivel de módulo ni SQL armado en otro archivo. Tampoco sabe si la escritura de verdad necesita el lock: para eso está el test que finaliza un torneo y prueba cada caso de uso de escritura.

## `sprody/lock-result-checked`
**Qué marca:** `await lockTournament(...)` como sentencia suelta, sin usar lo que devuelve.

**Qué previene:** `lockTournament` devuelve `false` si el torneo no existe. Ignorarlo deja escribir sin lock, apoyándose en que alguna FK falle más adelante. Usá `if (!(await lockTournament(...))) throw new TournamentNotFoundError()`.

## `sprody/like-requires-escape`
**Qué marca:** un SQL (literal o template) con `LIKE $n` o `ILIKE $n` que no sigue con `ESCAPE`. Está apagada en los specs, donde aparecen fragmentos de SQL en los `expect`.

**Qué previene:** los patrones de `sql-like.ts` (`containsPattern`, `prefixPattern`) escapan `%`, `_` y `\` con barra invertida. Sin `ESCAPE '\'`, esos escapes dejan de valer: buscar `a_b` encuentra `axb`, y `%` trae todo. En un buscador de usuarios eso convierte una búsqueda acotada en un listado completo.

**Limitación:** solo ve el patrón como parámetro (`$n`). Un `LIKE 'texto'` fijo no lo marca, porque no lleva datos del usuario.

## `sprody/session-cache-control`
**Qué marca:** en un controller, un handler que **no** es `@Public()` (ni en el método ni en la clase) con `@Header('Cache-Control', ...)` que:
- no es `no-store` y además lleva `public` o `s-maxage`, o le falta `private` o `no-cache` (por ejemplo `private, max-age=60`);
- o no viene con `@Header('Vary', ...)` que incluya `Authorization` y `Cookie`.

Las rutas `@OptionalAuth()` cuentan como con sesión: su respuesta también cambia según quién mira.

**Qué previene:** que la respuesta de una sesión se le muestre a otra. Salió de `GET /plantillas`, que respondía `private, max-age=60`: el navegador la reusaba 60 segundos sin preguntarle al back, así que si en el mismo navegador Ana cerraba sesión y entraba Beto, Beto veía las plantillas personalizadas de Ana. Con `public` pasa lo mismo, pero en cualquier proxy o CDN del camino. `private, no-cache` hace que el navegador revalide siempre (con el ETag que pone Express, el back arma la lista de quien pide y solo responde 304 si es idéntica) y `Vary` separa por sesión.

**Cómo cumplirla:** `@Header('Cache-Control', 'private, no-cache')` + `@Header('Vary', 'Origin, Authorization, Cookie')`, o `@Header('Cache-Control', 'no-store')`. El `Vary` repite `Origin` porque el `@Header` reemplaza el `Vary: Origin` que pone CORS. Una ruta `@Public()` con datos iguales para todos (como `GET /deportes`) puede ser `public, max-age=...`.

**Limitación:** solo ve `@Header` con texto literal. No ve headers puestos a mano con `res.setHeader` ni en un interceptor.

## `sprody/optional-auth-cache-control`
**Qué marca:** en un controller, un `@Get` con `@OptionalAuth()` (en el método o en la clase, y sin `@Public()`) que no declara `@Header('Cache-Control', ...)`.

**Qué previene:** que la respuesta de una sesión se reuse para otra o para un anónimo. Salió de la revisión de inscripción del torneo: `GET /torneos` responde distinto según quién mira (con sesión, la tarjeta reducida de un privado trae `costoInscripcion` y `aliasTransferencia`; sin sesión esas claves no vienen) y no mandaba `Cache-Control` ni `Vary`. Un proxy o CDN configurado para cachear, o el propio navegador, podía servirle a un anónimo la respuesta de un usuario logueado (las cookies de sesión no impiden guardar la respuesta). `session-cache-control` no lo veía porque solo revisa el valor cuando el header existe.

**Cómo cumplirla:** `@Header('Cache-Control', 'private, no-cache')` + `@Header('Vary', 'Origin, Authorization, Cookie')` (o `'no-store'`). El valor y el `Vary` los valida `session-cache-control`.

**Limitación:** igual que `session-cache-control`, solo ve `@Header` con texto literal; no ve headers puestos con `res.setHeader` o en un interceptor. No mira rutas con sesión obligatoria: con `Authorization` un caché compartido no guarda la respuesta salvo que diga `public`.

## `sprody/permission-before-state`
**Qué marca:** en `src/application/` (salvo specs), un método o función que lee `<algo>.isFinished` antes de llamar a `assertCanManage` o `assertIsOrganizer`.

**Qué previene:** que quien no gestiona un torneo se entere de su estado. Salió de la revisión de eliminar partido: `DELETE .../partidos/:partidoId` chequea el permiso primero, pero agregar equipo, crear y editar partido, cargar resultado y resolver solicitudes miraban antes si el torneo estaba finalizado. Un ADMIN o SUPERVISOR cualquiera recibía `409` con `motivo: "torneo_finalizado"` (desde ese cambio, todo 409 de torneo finalizado lo trae) en vez de `403`, y así sabía el estado de un torneo privado que no puede ver. El orden correcto es: torneo inexistente (404) → permiso (403) → estado (409) → el resto.

**Limitaciones:** solo ve `isFinished` y las dos funciones de permiso por nombre, dentro del mismo método. No ve un permiso chequeado en otra función ni otros estados (por ejemplo, el plazo de pronósticos). Los casos de uso sin permiso de gestión (unirse, pronosticar) no los marca.

## Reglas de oxlint activadas

| Regla | Qué previene |
| --- | --- |
| `@typescript-eslint/no-non-null-assertion` | `x!` apaga el chequeo de null; si un refactor mueve la guarda, aparece un `TypeError` (o un bypass de autorización si el `!` estaba sobre el actor). Estrechá el tipo con un `if` o `?.`. Desactivada en specs. |
| `no-template-curly-in-string` | `'Hola ${nombre}'` con comillas simples: no interpola, suele ser un bug. |
| `no-eval`, `no-new-func` | Ejecutar texto como código: inyección de código. |
| `no-restricted-imports` (dominio y aplicación) | Que el dominio/aplicación importe `infrastructure` o `pg`: rompe clean architecture y acerca SQL a la lógica de negocio. Desactivada en specs, que arman el wiring de prueba. |

## Lo que el lint no puede ver
Errores de lógica, como un modo `todos=true` que devolvía lo mismo que Explorar. Para eso van los
tests: hay uno que compara `todos=true` contra Explorar para un torneo privado.
