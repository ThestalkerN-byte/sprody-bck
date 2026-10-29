# Plan de autenticación

Registro, inicio de sesión, cierre de sesión, recuperación de contraseña, primer inicio y cambio de contraseña con la sesión abierta. El backend entrega un JWT y lo deja también en cookies `httpOnly`.

No se escribe código de producción hasta que este plan se apruebe.

## Decisiones

- El hash de contraseña usa **Argon2id**. Es el estándar actual recomendado por OWASP, por encima de bcrypt. bcrypt con pre-hash SHA-256 solo evita el límite de 72 bytes de bcrypt; no es más fuerte. Parámetros: memoria 64 MiB, 3 iteraciones, paralelismo 4 (defaults del paquete `argon2`). El hash se guarda en `password_hash`. La contraseña en claro no se persiste ni se loguea.
- «Recordar contraseña» se interpreta como **recuperación** (el usuario no recuerda la clave), no como «mantenerme conectado».
- El registro de la historia de usuario no pide contraseña, pero sin ella no puede haber login. El alta incluye `contrasena` y `confirmarContrasena`. Si preferís un alta sin clave y un mail para definirla, hay que decirlo antes de implementar.
- País, provincia y ciudad salen de `@countrystatecity/countries` (Countries States Cities Database). No hay tablas de catálogo. En `usuarios` se guardan los ids numéricos de esa librería.
- En la base, apellido, fecha de nacimiento y ubicación quedan **nullable**. El caso de uso de registro los exige. Así el superadmin y el organizador con clave provisoria (comentario actual de `usuarios`) no quedan obligados a tener lugar de nacimiento. `debe_cambiar_password` sigue siendo el primer inicio: lo marca quien crea la cuenta con clave provisoria; el auto-registro nace en `false`.
- No hay servidor de correo. La recuperación genera un token de un solo uso y lo entrega un puerto `PasswordResetNotifier`. La implementación de ahora lo escribe en el log. El envío por SMTP queda para cuando exista esa infraestructura. La API nunca devuelve el token.
- Tras el registro la API inicia sesión (cookies + JWT en el cuerpo).
- La fecha de nacimiento debe ser una fecha válida y anterior a hoy. No hay edad mínima hasta que se defina.

## 1. Arquitectura y flujo de datos

NestJS sigue como está: dominio inmutable, persistencia PostgreSQL con `ConnectionManager`, módulo de auth en el borde HTTP.

```
HTTP  →  AuthController / GeoController
            │  ValidationPipe (mensajes «Es obligatorio»)
            ▼
         AuthService (casos de uso)
            │
            ├── PasswordHasher (Argon2id)
            ├── TokenService (JWT de acceso)
            ├── UserRepository / SessionRepository / PasswordResetRepository
            ├── GeoRepository
            └── PasswordResetNotifier
            ▼
         AuthCookieWriter  →  Set-Cookie httpOnly
```

El JWT de acceso dura 15 minutos y viaja en el cuerpo y en la cookie `sprody_access`. El refresh es un token opaco de 32 bytes, dura 7 días, viaja solo en la cookie `sprody_refresh` y en la tabla `sesiones` se guarda su SHA-256. El logout y la rotación marcan la fila como revocada. Sin fila vigente no hay refresh: el cierre de sesión invalida la sesión aunque alguien copie la cookie.

Cookies: `HttpOnly`, `SameSite=Lax`, `Secure` según `COOKIE_SECURE`, `Path=/` para el access y `Path=/auth` para el refresh. CORS con `credentials: true` y origen `FRONTEND_ORIGIN`.

Payload del access token: `sub` (id de usuario), `email`, `roles`, `mustChangePassword`. No incluye el hash.

### Registro

1. Validar presencia de nombre, apellido, país, provincia, ciudad y fecha de nacimiento. Cada uno ausente responde `Es obligatorio` en ese campo.
2. Validar email, que las contraseñas coincidan y que la cadena país → provincia → ciudad exista.
3. Rechazar email duplicado (comparación con `lower(email)`, índice ya existente).
4. Hashear con Argon2id.
5. Insertar `usuarios` y `usuario_roles` con el rol `jugador` (`44444444-4444-4444-8444-444444444444`) en una transacción. `activo = true`, `debe_cambiar_password = false`.
6. Crear sesión y responder 201 con el usuario público (sin hash) más las cookies.

### Login

1. Buscar por email normalizado.
2. Si no existe o la contraseña no verifica, responder 401 con el mismo mensaje genérico (`Credenciales inválidas`), para no revelar cuál falló.
3. Si `activo` es false, 403.
4. Emitir tokens. Si `debe_cambiar_password` es true, el claim va en true y el guard de primer inicio solo deja pasar `GET /auth/me`, `POST /auth/change-password` y `POST /auth/logout`.

### Logout

Exige access token. Revoca la sesión del refresh asociado y borra las dos cookies.

### Refresh

`POST /auth/refresh` lee la cookie de refresh, busca el hash vigente y no vencido, rota el token (revoca el anterior, emite otro) y renueva las cookies.

### Recordar contraseña

1. `POST /auth/forgot-password` con el email. La respuesta es siempre 200 y el mismo texto, exista o no la cuenta.
2. Si existe y está activa, se guarda el hash del token en `recuperaciones_password` (expira a los 30 minutos, un solo uso) y el notificador lo loguea.
3. `POST /auth/reset-password` recibe el token y la nueva contraseña. Si el token no existe, expiró o ya se usó, 400. Si vale, actualiza el hash, `password_actualizado_en`, pone `debe_cambiar_password` en false, marca el token usado y revoca las sesiones de ese usuario.

### Primer inicio y cambio ya logueado

Los dos usan `POST /auth/change-password` con la contraseña actual y la nueva.

- Verifica la actual.
- La nueva no puede ser igual a la actual y cumple la política (mínimo 8 caracteres, al menos una letra y un número).
- Actualiza hash, `password_actualizado_en` y `debe_cambiar_password = false`.
- Revoca el resto de sesiones y deja viva solo la actual, con tokens nuevos.

### Catálogos para los desplegables

- `GET /geo/paises`
- `GET /geo/paises/:paisId/provincias`
- `GET /geo/paises/:paisId/provincias/:provinciaId/ciudades`

Cada ítem es `{ id, nombre }`. Provincia solo devuelve filas de ese país. Ciudad solo devuelve filas de esa provincia. Sin autenticación: el formulario de registro es público.

### Errores de validación

```json
{
  "statusCode": 400,
  "message": "Datos inválidos",
  "errors": [
    { "field": "nombre", "message": "Es obligatorio" },
    { "field": "apellido", "message": "Es obligatorio" },
    { "field": "pais", "message": "Es obligatorio" },
    { "field": "provincia", "message": "Es obligatorio" },
    { "field": "ciudad", "message": "Es obligatorio" },
    { "field": "fechaNacimiento", "message": "Es obligatorio" }
  ]
}
```

El cuerpo del registro usa `paisId`, `provinciaId` y `ciudadId`. El `field` del error de presencia es `pais`, `provincia` y `ciudad`, como en la historia.

## 2. Archivos

### Esquema y seed

- `database/schema.sql` — columnas nuevas en `usuarios`; tablas `paises`, `provincias`, `ciudades`, `sesiones`, `recuperaciones_password`.
- `database/diagrama.md` — reflejar esas tablas.
- `database/seed-geo.ts` — carga el catálogo. Script npm `seed:geo`.

Columnas nuevas de `usuarios`:

| Columna | Tipo |
|---|---|
| `apellido` | `varchar(120)` nullable |
| `fecha_nacimiento` | `date` nullable |
| `pais_id` | `uuid` FK nullable |
| `provincia_id` | `uuid` FK nullable |
| `ciudad_id` | `uuid` FK nullable |

`nombre` sigue siendo obligatorio en la base.

### Dominio (estilo de `user.ts`: 4 espacios, comillas dobles)

- `src/domain/abstract/users/iUser.ts`, `user.ts`, `user.model.ts`, `user.model.spec.ts` — apellido, nacimiento y ubicación.
- `src/domain/superadmin/superadmin.ts` — alinear el constructor con `User`.
- `src/domain/geo/` — `country`, `province`, `city` (interfaz, entidad, modelo y spec de cada uno).
- `src/domain/session/` — sesión de refresh.
- `src/domain/password-reset/` — token de recuperación.

### Infraestructura y HTTP (estilo de `app.module.ts`: 2 espacios, comillas simples)

- `src/infrastructure/security/password-hasher.ts`
- `src/infrastructure/security/token.service.ts`
- `src/infrastructure/security/auth-cookie.writer.ts`
- `src/infrastructure/persistence/user.repository.ts`
- `src/infrastructure/persistence/session.repository.ts`
- `src/infrastructure/persistence/password-reset.repository.ts`
- `src/infrastructure/persistence/geo.repository.ts`
- `src/infrastructure/notifications/log-password-reset.notifier.ts`
- `src/auth/` — módulo, controller, service, DTOs, `JwtAuthGuard`, `MustChangePasswordGuard`.
- `src/geo/` — módulo, controller, service.
- `src/app.module.ts`, `src/main.ts` — registrar módulos, `cookie-parser`, `ValidationPipe`, CORS con credenciales.
- `.env.example` — `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL`, `COOKIE_SECURE`, `COOKIE_SAMESITE`, `FRONTEND_ORIGIN`.

### Dependencias

`argon2`, `@nestjs/jwt`, `cookie-parser`, `@types/cookie-parser`, `class-validator`, `class-transformer`, `country-state-city`.

## 3. Impactos

- Hay que volver a ejecutar `database/schema.sql`. Ese script borra y recrea el esquema: se pierden los datos locales de esas tablas.
- Cambia el constructor de `User` y, por lo tanto, el de `SuperAdmin`.
- El registro público crea jugadores. No crea organizadores ni superadmins.
- Cualquier ruta futura que use `JwtAuthGuard` hereda el bloqueo de primer inicio.
- El seed geográfico es un paso manual posterior al esquema. Sin ese seed, los desplegables responden listas vacías y el registro no puede validar la ubicación.

## 4. Criterios de aceptación y pruebas

- Registrar sin nombre, apellido, país, provincia, ciudad o fecha de nacimiento devuelve 400 y `Es obligatorio` en el campo que falta.
- Registrar con provincia de otro país, o ciudad de otra provincia, devuelve 400.
- Registrar con email ya usado devuelve 409.
- La fila guardada tiene hash Argon2id, nunca la contraseña en claro, y el rol jugador.
- Login correcto setea las dos cookies `httpOnly` y devuelve el access token. Login incorrecto devuelve 401 sin distinguir email y contraseña.
- Logout borra cookies y deja el refresh inutilizable.
- Forgot-password responde 200 aunque el email no exista. Reset con token vencido o reutilizado falla. Reset válido permite el login nuevo y deja de aceptar el anterior.
- Login con `debe_cambiar_password` permite cambiar la clave y cerrar sesión, y rechaza el resto. Después del cambio el flag queda en false.
- Cambio de contraseña autenticado rechaza la clave actual incorrecta y una clave nueva que no cumple la política.
- Los tres GET de geo respetan la cascada.
- Specs de mapeo de `User` y de las entidades nuevas. Tests unitarios de los casos de uso con repositorios falsos. `tsc -p tsconfig.build.json --noEmit` y `npm test` en verde.

## Fuera de este alcance

- Pantallas de frontend.
- Envío real de email.
- Alta de organizador por el superadmin.
- «Recordarme» como sesión más larga.
- Verificación de email al registrarse.
