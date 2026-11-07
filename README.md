# Sprody backend

API de Sprody en NestJS. Esta guía deja la base local lista y después levanta el backend.

## Requisitos

- Node.js 22 o superior
- PostgreSQL 13 o superior (en este proyecto se usa PostgreSQL 18 con pgAdmin)
- npm

## 1. Instalar dependencias

En la raíz del repositorio:

```bash
npm install --legacy-peer-deps
```

`--legacy-peer-deps` hace falta porque una dependencia del proyecto todavía no declara compatibilidad con NestJS 12. Sin ese flag, `npm install` puede cortar por un conflicto de versiones.

## 2. Crear la base local

### 2.1. Crear la base `sprody`

En pgAdmin:

1. Conectate al servidor local (host `localhost`, puerto `5432`).
2. Clic derecho en **Databases** → **Create** → **Database**.
3. Nombre: `sprody`.
4. Guardá.

La base tiene que existir antes de correr el script. El script no la crea: crea las tablas adentro.

Desde la terminal, si `psql` está en el PATH:

```bash
psql -h localhost -p 5432 -U postgres -c "CREATE DATABASE sprody;"
```

En la instalación de PostgreSQL 18 para macOS, `psql` suele estar en `/Library/PostgreSQL/18/bin/psql`. Si el comando no se encuentra, usá esa ruta o seguí por pgAdmin.

Si la base ya existe, este paso se salta. `CREATE DATABASE` falla si `sprody` ya está creada.

### 2.2. Ejecutar el esquema

El archivo es [database/schema.sql](database/schema.sql).

En pgAdmin:

1. Clic derecho sobre la base **sprody** → **Query Tool**.
2. Abrí `database/schema.sql`.
3. Ejecutá el archivo completo (F5).

Por terminal:

```bash
psql -h localhost -p 5432 -U postgres -d sprody -f database/schema.sql
```

El script vuelve a crear el esquema desde cero. Si esas tablas ya tienen datos, los borra. Los avisos `does not exist, skipping` de la primera corrida son normales: intenta borrar tablas que todavía no existen.

Al terminar quedan, entre otras, `roles`, `usuarios`, `sesiones` y `recuperaciones_password`, y los roles `SADMIN`, `ADMIN`, `SUPERVISOR`, `JUGADOR` e `INVITADO`. El registro público asigna `JUGADOR`.

Países, provincias y ciudades no se cargan en PostgreSQL. El backend los lee de la librería `@countrystatecity/countries` ([Countries States Cities Database](https://github.com/dr5hn/countries-states-cities-database)). En `usuarios` solo se guardan los ids numéricos que devuelve esa librería.

## 3. Configurar la conexión y la autenticación

Copiá el ejemplo y completalo. `.env` no se commitea.

```bash
cp .env.example .env
```

Variables de la base:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=sprody
DB_USER=postgres
DB_PASSWORD=la-clave-de-tu-usuario-postgres
DB_POOL_MAX=5
```

`DB_PASSWORD` no puede quedar vacía. Es la clave del usuario de PostgreSQL, no una clave de la aplicación.

Variables de autenticación:

```env
JWT_ACCESS_SECRET=
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=7d
COOKIE_SECURE=false
COOKIE_SAMESITE=lax
FRONTEND_ORIGIN=http://localhost:5173
```

`JWT_ACCESS_SECRET` tiene que tener al menos 16 caracteres. Podés generar uno así:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Pegá el resultado en `JWT_ACCESS_SECRET`. Cada integrante usa su propio secreto local.

`FRONTEND_ORIGIN` es el origen del front. El backend acepta cookies solo desde ese origen. En local, con el front en Vite, dejá `http://localhost:5173`.

`COOKIE_SECURE=false` corresponde a HTTP local. En HTTPS tiene que ser `true`.

## 4. Levantar el backend

```bash
npm run start:dev
```

La API queda en `http://localhost:3000`. Si `PORT` está definido en el entorno, usa ese puerto.

Al arrancar tiene que loguear la conexión a PostgreSQL. Si falta una variable, el proceso termina con el nombre de la variable que falta.

Swagger, con los endpoints y el esquema de cada cuerpo, está en:

[http://localhost:3000/api](http://localhost:3000/api)

Para comprobar que el proceso responde:

```bash
curl http://localhost:3000/
```

La respuesta es `Hello World!`.

Otros comandos:

```bash
npm run start      # una sola vez, sin recargar al guardar
npm run build
npm run start:prod # usa el build de dist/
npm test
npm run test:e2e
```

## 5. Usar la API

El registro y el login devuelven el access token en el cuerpo y lo dejan también en cookies `HttpOnly`:

- `sprody_access`: JWT de acceso, 15 minutos, cookie en todo el sitio.
- `sprody_refresh`: token opaco de 7 días, cookie solo en rutas `/auth`. En la base se guarda su SHA-256.

Desde un navegador o el front, las llamadas tienen que ir con credenciales (`credentials: 'include'`). También se puede mandar `Authorization: Bearer <accessToken>`.

### Catálogo para el registro

| Método | Ruta | Uso |
|---|---|---|
| `GET` | `/geo/paises` | Países |
| `GET` | `/geo/paises/:paisId/provincias` | Provincias de ese país |
| `GET` | `/geo/paises/:paisId/provincias/:provinciaId/ciudades` | Ciudades de esa provincia |

Cada ítem es `{ "id": 11, "nombre": "Argentina" }`. El `id` es el número de la librería. La ciudad se pide con el país y la provincia porque la librería resuelve las ciudades con esos dos datos.

Estos GET son públicos.

### Autenticación

| Método | Ruta | Uso |
|---|---|---|
| `POST` | `/auth/register` | Alta de jugador e inicio de sesión |
| `POST` | `/auth/login` | Inicio de sesión |
| `POST` | `/auth/logout` | Cierra la sesión y revoca el refresh |
| `POST` | `/auth/refresh` | Rota el refresh y emite un access token nuevo |
| `POST` | `/auth/forgot-password` | Pide el token para restablecer la contraseña |
| `POST` | `/auth/reset-password` | Define la clave nueva con ese token |
| `POST` | `/auth/change-password` | Cambio con la sesión abierta |
| `GET` | `/auth/me` | Usuario de la sesión |

Registro. `paisId`, `provinciaId` y `ciudadId` son los ids del catálogo. La contraseña necesita al menos 8 caracteres, una letra y un número.

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/auth/register \
  -H 'Content-Type: application/json' \
  -d '{
    "nombre": "Ana",
    "apellido": "Lopez",
    "email": "ana@sprody.test",
    "paisId": 11,
    "provinciaId": 3642,
    "ciudadId": 653,
    "fechaNacimiento": "2000-01-15",
    "contrasena": "Secreta1",
    "confirmarContrasena": "Secreta1"
  }'
```

En ese ejemplo, `11` es Argentina, `3642` es Córdoba y `653` es Alta Gracia. Para otro lugar, tomá un país de `GET /geo/paises`, una provincia de ese país y una ciudad de esa provincia. Si la provincia no pertenece al país, o la ciudad no pertenece a la provincia, la API responde 400.

Si falta nombre, apellido, país, provincia, ciudad o fecha de nacimiento, el campo vuelve con `"message": "Es obligatorio"`.

Login:

```bash
curl -i -c cookies.txt -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"ana@sprody.test","contrasena":"Secreta1"}'
```

La respuesta 201 del registro y la 200 del login incluyen `accessToken` y `user`. Las cookies quedan en `cookies.txt` para los `curl` siguientes (`-b cookies.txt`).

Cambio de contraseña ya logueado:

```bash
curl -b cookies.txt -X POST http://localhost:3000/auth/change-password \
  -H 'Content-Type: application/json' \
  -d '{"contrasenaActual":"Secreta1","contrasenaNueva":"NuevaClave1"}'
```

Si la cuenta tiene `debe_cambiar_password` (clave provisoria cargada por un administrador), el login entra, pero el resto de las rutas autenticadas responde 403 hasta que se cambie la contraseña. Mientras tanto se puede llamar a `GET /auth/me`, `POST /auth/change-password` y `POST /auth/logout`.

Recuperación de contraseña: `POST /auth/forgot-password` con `{ "email": "..." }` responde siempre el mismo texto, exista o no la cuenta. El token de un solo uso dura 30 minutos y, hasta que haya envío de mail, se imprime en la consola del servidor. Después se envía a `POST /auth/reset-password` con `token`, `contrasena` y `confirmarContrasena`.

Logout:

```bash
curl -b cookies.txt -X POST http://localhost:3000/auth/logout
```
