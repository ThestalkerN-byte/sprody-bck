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

## 6. Fuera de alcance: ingreso a torneos (otra rama)

Esta rama solo deja la autorización por rol. La lógica de ingreso se implementa en otra rama.

Reglas de negocio a implementar:

- Un `JUGADOR` puede **entrar directamente** a un torneo de visibilidad `publico`.
- Para un torneo `privado`, el `JUGADOR` **solicita el ingreso**. La solicitud la **acepta o rechaza** el `SUPERVISOR` del torneo o el `ADMIN` que lo organiza (y el `SADMIN`, que tiene todos los permisos).
- Al aceptarse el ingreso (o entrar directo a uno público) se crea la fila en `torneo_participantes`, que es lo que exige `fn_validar_pronostico` para guardar pronósticos.

Estado actual del esquema (`database/schema.sql`) para tener en cuenta:

- `torneos.visibilidad` ya distingue `publico` y `privado`, y `torneos.token_invitacion` existe para el link de invitación de los privados.
- `torneo_participantes` guarda solo a quienes ya participan. **No hay tabla ni estado para solicitudes pendientes**: hará falta modelarla (por ejemplo `torneo_solicitudes` con estado `pendiente`/`aceptada`/`rechazada`) y decidir si el token de invitación evita la aprobación.
- `torneo_supervisores` define quién es supervisor de cada torneo; la autorización de aprobar debe comprobar que el usuario sea supervisor **de ese torneo** o su organizador, no solo tener el rol `SUPERVISOR` (el rol solo habilita; la pertenencia al torneo se valida en el caso de uso).

Rutas previstas (a definir en esa rama): solicitar ingreso, listar solicitudes del torneo, aceptar y rechazar solicitud. La ruta `POST /torneos/:torneoId/unirse` de esta rama pasará a cubrir el ingreso directo a públicos y la creación de la solicitud en privados.

