# Plan: capa de auth de torneos

Autorización por rol para crear y gestionar un torneo y para unirse a él. No se escribe código de producción hasta que este plan se apruebe.

## Decisiones

- No existe el rol `ORGANIZADOR`. En la base el organizador del torneo es un usuario con rol `ADMIN` (`fn_validar_torneo` llama a `fn_exigir_rol(..., 'ADMIN')`). En esta capa, `ORGANIZADOR` se trata como `ADMIN`.
- `SADMIN` es el rol superior: `RolesGuard` lo deja pasar en cualquier ruta con `@Roles`, y `fn_exigir_rol` en la base lo acepta en lugar de cualquier otro rol. Crear y gestionar un torneo es solo de organizadores (`ADMIN`) y `SADMIN`; `SUPERVISOR` no puede. Unirse a un torneo es de `JUGADOR` (más `SADMIN`); `unirse` y `participar` son la misma acción, por eso hay una sola ruta. `ADMIN`, `SUPERVISOR` e `INVITADO` reciben 403 al unirse, y `JUGADOR` e `INVITADO` reciben 403 al crear o gestionar. Un request sin sesión sigue recibiendo 401 por el guard de JWT que ya está activo.
- Esta entrega es solo la capa HTTP de autorización. No persiste torneos, participantes ni pronósticos. Cada ruta, si el rol es válido, responde 501 hasta que exista el caso de uso.
- Se ajusta `fn_exigir_rol` para que `SADMIN` cumpla cualquier rol exigido por los triggers; los demás roles siguen igual (un `SUPERVISOR` no puede ser organizador).

## 1. Arquitectura y flujo

`JwtAuthGuard` ya es global: lee el JWT (header Bearer o cookie `sprody_access`), carga el usuario y deja `request.auth.roles`. Después corre `MustChangePasswordGuard`. El guard nuevo corre en tercer lugar.

```
Request
  → JwtAuthGuard          (401 si no hay sesión)
  → MustChangePasswordGuard
  → RolesGuard            (403 si el rol no está en @Roles)
  → TorneosController     (501 si pasó la auth)
```

Si el handler no tiene `@Roles`, el guard nuevo no restringe. Login, registro, geo y el resto de rutas actuales no cambian. Las rutas `@Public()` tampoco pasan por el chequeo de rol.

## 2. Rutas

| Servicio | Método y ruta | Roles |
| --- | --- | --- |
| Crear torneo | `POST /torneos` | SADMIN, ADMIN |
| Gestionar torneo | `PATCH /torneos/:torneoId` | SADMIN, ADMIN |
| Unirse al torneo | `POST /torneos/:torneoId/unirse` | SADMIN, JUGADOR |

`torneoId` se valida como UUID. Un id mal formado responde 400.

## 3. Archivos

- Crear `src/auth/roles.decorator.ts`: `@Roles(...)` guarda la lista de roles.
- Crear `src/auth/roles.guard.ts`: lee `request.auth.roles` y compara con el metadata. Sin metadata, deja pasar. Sin intersección, `ForbiddenException` con el mensaje `No tenés permiso para esta acción`.
- Crear `src/auth/roles.guard.spec.ts`.
- Registrar `RolesGuard` como tercer `APP_GUARD` en `src/auth/auth.module.ts`.
- Crear `src/torneos/torneos.controller.ts` y `src/torneos/torneos.module.ts`.
- Importar `TorneosModule` en `src/app.module.ts`.

## 4. Impacto

- Un `JUGADOR` logueado no puede crear ni gestionar torneos; solo `ADMIN` y `SADMIN` pueden. Solo `JUGADOR` y `SADMIN` pueden unirse.
- El trigger `fn_validar_pronostico` sigue exigiendo rol `JUGADOR` y una fila en `torneo_participantes` para guardar un pronóstico. Esta capa no escribe esa fila.
- No hay cambio de esquema ni de roles sembrados.

## 5. Criterios de aceptación y pruebas

- Sin token: 401 en las tres rutas.
- Crear y gestionar: `JUGADOR`, `SUPERVISOR` e `INVITADO` reciben 403; `ADMIN` y `SADMIN` pasan el guard y la ruta responde 501.
- Unirse: `ADMIN`, `SUPERVISOR` e `INVITADO` reciben 403; `JUGADOR` y `SADMIN` pasan el guard y la ruta responde 501.
- `POST /auth/login` y `GET /geo/paises` siguen públicos.
- Spec del guard cubre rol permitido, rol ausente, sin metadata y ruta pública.
- `npx vitest run src/auth/roles.guard.spec.ts` y `tsc -p tsconfig.build.json --noEmit`.

## 6. Ingreso a torneos (rama `dev-torneo-visibilidad`)

Reglas de negocio:

- Un `JUGADOR` **entra directamente** a un torneo de visibilidad `publico`.
- En un torneo `privado` el `JUGADOR` **solicita el ingreso**. La solicitud la **acepta o rechaza** el `SUPERVISOR` de ese torneo o el `ADMIN` que lo organiza (y el `SADMIN`).
- Al aceptar (o al entrar directo a uno público) se crea la fila en `torneo_participantes`, que es lo que exige `fn_validar_pronostico` para guardar pronósticos.

Implementado:

- **Esquema** (`database/schema.sql`): tabla `torneo_solicitudes` (`pendiente`/`aceptada`/`rechazada`, una sola pendiente por jugador y torneo, se puede volver a solicitar tras un rechazo), trigger `fn_validar_solicitud` y CHECK `torneos_token_visibilidad_ck` (un torneo público no lleva token). Hay que volver a correr el script en las bases ya creadas.
- **Dominio** (`src/domain/tournament-join-request/`): entidad, model y puertos.
- **Aplicación** (`src/application/tournaments/`): `JoinTournament`, `ListJoinRequests`, `ResolveJoinRequest`. La autorización por torneo (`SADMIN`, organizador o supervisor *de ese torneo*) vive en el caso de uso; el rol `SUPERVISOR` solo habilita la ruta.
- **Infraestructura**: repositorios Postgres en `src/infrastructure/persistence/pg-*`. Aceptar actualiza la solicitud y crea el participante en una misma transacción.
- **HTTP** (`src/torneos/`): errores traducidos a 404/403/409 por `TournamentErrorFilter`.

| Ruta | Roles | Respuesta |
| --- | --- | --- |
| `POST /torneos/:torneoId/unirse` | JUGADOR | 201 `ingresado` (público) o 202 `solicitud_pendiente` (privado) |
| `GET /torneos/:torneoId/solicitudes?estado=` | ADMIN, SUPERVISOR | lista |
| `POST /torneos/solicitudes/:solicitudId/aceptar` | ADMIN, SUPERVISOR | 200 |
| `POST /torneos/solicitudes/:solicitudId/rechazar` | ADMIN, SUPERVISOR | 200 |
| `POST /torneos/:torneoId/invitacion` | ADMIN (organizador del torneo) | 201 `{token, ruta}`; regenerar invalida el link anterior; 409 si el torneo es público |
| `GET /torneos/invitacion/:token` | cualquier rol autenticado | `{torneoId, nombre, redirigirA}`; 404 si el token no existe |

`SADMIN` pasa todas. `POST /torneos` y `PATCH /torneos/:torneoId` siguen respondiendo 501.

Link de invitación (`token_invitacion`, resuelto): en un torneo privado **solo redirige** al torneo; **no da ingreso**, entrar sigue exigiendo `POST /torneos/:torneoId/unirse` (solicitud pendiente). **Solo el organizador del torneo (y el SADMIN)** puede generarlo; un supervisor no. Regenerarlo reemplaza el token y deja inválido el anterior. Casos de uso `GenerateInvitationLink` y `ResolveInvitationLink`; `TorneosModule` instancia `TokenService` por su cuenta porque `AuthModule` no exporta `TokenIssuer`.

## 7. Edición de roles de usuarios

Regla de negocio: dentro de la edición de usuarios hay un método **solo para `SADMIN`** que reemplaza los roles de un usuario.

- Ruta: `PATCH /usuarios/:usuarioId/roles`, body `{ "roles": ["ADMIN", ...] }`, respuesta `{ id, email, roles }`. `PATCH /usuarios/:id` para otros campos del perfil queda para otra tarea.
- Caso de uso `UpdateUserRoles` (`src/application/users/`): roles no vacíos, sin repetidos y dentro de `SADMIN|ADMIN|SUPERVISOR|JUGADOR|INVITADO` (400); usuario inexistente 404; no-SADMIN 403; un `SADMIN` no puede quitarse a sí mismo el rol `SADMIN` (409). El reemplazo corre en una transacción (`RoleRepository.replaceForUser`).
- HTTP en `src/usuarios/` (`UsuariosModule`, `UserErrorFilter`).
- Pendiente: todavía no hay forma de asignar supervisores a un torneo (`torneo_supervisores`); tener el rol `SUPERVISOR` solo habilita las rutas.
