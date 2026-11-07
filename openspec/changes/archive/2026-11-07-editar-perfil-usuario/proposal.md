## Why

Hoy un usuario no puede corregir sus propios datos (nombre, apellido, fecha de nacimiento, ubicación) después de registrarse: solo existe `PATCH /usuarios/:usuarioId/roles`, exclusivo de SADMIN. El controller de usuarios ya deja anotado que el resto del perfil queda para otra tarea; esta es esa tarea.

## What Changes

- Nueva ruta `PATCH /usuarios/:usuarioId` que actualiza parcialmente el perfil del usuario.
- Campos editables: `nombre`, `apellido`, `fechaNacimiento` y la ubicación (`paisId`, `provinciaId`, `ciudadId`, que se envían y validan juntos).
- Autorización: el propio usuario sobre su cuenta, y `SADMIN` sobre cualquier cuenta. Cualquier otro recibe 403. Es el mismo criterio "SADMIN equivale al dueño" que el resto de los métodos nuevos.
- Se aplican las mismas validaciones que el registro (largos, fecha válida y no futura, ubicación en cascada).
- Respuesta 200 con el mismo formato público que arma `auth.presenter` (`{id, nombre, apellido, email, fechaNacimiento, paisId, provinciaId, ciudadId, roles, mustChangePassword}`).
- Nuevo método de actualización de perfil en el puerto `UserRepository` y en `PgUserRepository`; nuevo caso de uso `UpdateUserProfile` en `src/application/users`; DTO y handler en `src/usuarios`; el `UserErrorFilter` traduce el error de permisos.
- `PATCH /usuarios/:usuarioId/roles` no se toca (sigue siendo solo SADMIN).

### Supuestos (para que los revises)

1. Pueden editar el perfil el propio usuario y `SADMIN`. Por eso la ruta no lleva `@Roles` restrictivo: el chequeo de propiedad vive en el caso de uso (el guard de roles no conoce el `:usuarioId`). Las demás cuentas reciben 403.
2. No editables por esta ruta: `email` (cambiar el correo necesita verificación y es su propio flujo), contraseña (ya tiene `change-password` / reset), `roles` (ruta aparte), `activo` y `debe_cambiar_password`. Si el body trae alguno, el `ValidationPipe` global (`forbidNonWhitelisted`) responde 400.
3. Semántica PATCH parcial: un campo omitido no cambia. `nombre`, `apellido` y `fechaNacimiento` son obligatorios en el registro, así que `null` o vacío en esos campos es 400 (no se permite borrarlos). El body debe traer al menos un campo editable; un body `{}` es 400.
4. La ubicación es todo o nada: si se envía alguno de `paisId`, `provinciaId`, `ciudadId`, hay que enviar los tres y la terna se valida con `GeoRepository.locationExists`. Mandar solo uno es 400 con error sobre el campo faltante.
5. El orden de chequeo es: usuario inexistente (404) contra permisos (403). Para evitar enumerar cuentas, un no-SADMIN que apunta a un id ajeno recibe 403 sin importar si existe; un SADMIN que apunta a un id inexistente recibe 404.
6. `updated_at` lo mantiene el trigger `usuarios_set_updated_at` ya existente en la base; el repositorio no lo setea a mano.
7. Se trimmean `nombre`/`apellido` como en el registro y la fecha se compara contra el reloj inyectado (`Clock`).

### Preguntas abiertas

- ¿Debe poder cambiar `activo` un SADMIN (desactivar/reactivar cuentas)? Quedó fuera: implicaría revocar las sesiones de refresh (`sesiones.revocada_en`) y definir qué pasa con el access token vigente. Se propone un cambio aparte.
- ¿Querés que el SADMIN editando a otro usuario deje alguna traza de auditoría? No existe infraestructura de auditoría hoy; no se incluye.

## Capabilities

### New Capabilities
- `user-profile`: edición parcial de los datos de perfil de un usuario (`PATCH /usuarios/:usuarioId`), con reglas de autorización, validación y respuesta.

### Modified Capabilities
<!-- Ninguna: openspec/specs está vacío; la edición de roles no cambia. -->

## Impact

- Código: `src/domain/auth/user.repository.ts`, `src/infrastructure/persistence/pg-user.repository.ts`, `src/application/users/` (caso de uso, errores, spec), `src/usuarios/` (DTO, controller, módulo, filtro), reutiliza `src/auth/auth.presenter.ts` y las validaciones de `src/application/auth/validation.ts`.
- Los fakes de `UserRepository` en specs existentes (`update-user-roles.spec.ts`, specs de auth) deben sumar el método nuevo.
- Base de datos: sin migraciones (columnas, CHECKs y trigger de `updated_at` ya existen).
- API: una ruta nueva; sin cambios incompatibles. `IMPLEMENTATION_PLAN.md` suma una sección 8.
