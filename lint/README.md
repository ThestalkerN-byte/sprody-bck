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
**Cómo cumplirla:** no devolver esos campos. Si es necesario (por ejemplo, el propio usuario ve su
email), desactivala en la línea explicando quién lo ve y por qué.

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
**Qué marca:** `@UseGuards(ThrottlerGuard)`.

**Qué previene:** el guard ya es global. Repetirlo en una ruta hace que cada pedido cuente dos veces, y el límite real queda en la mitad del declarado.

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
