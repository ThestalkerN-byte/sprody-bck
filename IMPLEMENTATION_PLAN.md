# Plan: capa de auth de torneos

Autorización por rol para crear y gestionar un torneo, unirse y participar. No se escribe código de producción hasta que este plan se apruebe.

## Decisiones

- No existe el rol `ORGANIZADOR`. En la base el organizador del torneo es un usuario con rol `ADMIN` (`fn_validar_torneo` llama a `fn_exigir_rol(..., 'ADMIN')`). En esta capa, `ORGANIZADOR` se trata como `ADMIN`.
- Las cuatro rutas exigen sesión válida y uno de estos roles: `SADMIN`, `ADMIN`, `SUPERVISOR`. `JUGADOR` e `INVITADO` reciben 403. Un request sin sesión sigue recibiendo 401 por el guard de JWT que ya está activo.
- Esta entrega es solo la capa HTTP de autorización. No persiste torneos, participantes ni pronósticos. Cada ruta, si el rol es válido, responde 501 hasta que exista el caso de uso.
- No se cambian los triggers de PostgreSQL. Cuando más adelante se inserte un torneo, la base sigue exigiendo que `organizador_id` tenga rol `ADMIN`. Un `SADMIN` o un `SUPERVISOR` sin ese rol podrá llamar la ruta y la base rechazará el insert.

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
| Crear torneo | `POST /torneos` | SADMIN, ADMIN, SUPERVISOR |
| Gestionar torneo | `PATCH /torneos/:torneoId` | SADMIN, ADMIN, SUPERVISOR |
| Unirse al torneo | `POST /torneos/:torneoId/unirse` | SADMIN, ADMIN, SUPERVISOR |
| Participar del torneo | `POST /torneos/:torneoId/participar` | SADMIN, ADMIN, SUPERVISOR |

`torneoId` se valida como UUID. Un id mal formado responde 400.

## 3. Archivos

- Crear `src/auth/roles.decorator.ts`: `@Roles(...)` guarda la lista de roles.
- Crear `src/auth/roles.guard.ts`: lee `request.auth.roles` y compara con el metadata. Sin metadata, deja pasar. Sin intersección, `ForbiddenException` con el mensaje `No tenés permiso para esta acción`.
- Crear `src/auth/roles.guard.spec.ts`.
- Registrar `RolesGuard` como tercer `APP_GUARD` en `src/auth/auth.module.ts`.
- Crear `src/torneos/torneos.controller.ts` y `src/torneos/torneos.module.ts`.
- Importar `TorneosModule` en `src/app.module.ts`.

## 4. Impacto

- Quien no tenga `SADMIN`, `ADMIN` o `SUPERVISOR` no puede llamar estas rutas, incluido un `JUGADOR` logueado.
- El trigger `fn_validar_pronostico` sigue exigiendo rol `JUGADOR` y una fila en `torneo_participantes` para guardar un pronóstico. Esta capa no escribe esa fila.
- No hay cambio de esquema ni de roles sembrados.

## 5. Criterios de aceptación y pruebas

- Sin token: 401 en las cuatro rutas.
- Token de `JUGADOR` o `INVITADO`: 403.
- Token de `SADMIN`, `ADMIN` o `SUPERVISOR`: pasa el guard y la ruta responde 501.
- `POST /auth/login` y `GET /geo/paises` siguen públicos.
- Spec del guard cubre rol permitido, rol ausente, sin metadata y ruta pública.
- `npx vitest run src/auth/roles.guard.spec.ts` y `tsc -p tsconfig.build.json --noEmit`.
