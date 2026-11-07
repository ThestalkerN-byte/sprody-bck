## 1. Puerto y persistencia

- [x] 1.1 Agregar `updateProfile(id, patch)` (patch parcial con `name`, `lastName`, `birthDate`, `countryId`, `provinceId`, `cityId`; devuelve `User | null`) al puerto `src/domain/auth/user.repository.ts`; verificar con `npx tsc --noEmit` que fallan solo los fakes pendientes.
- [x] 1.2 Implementar `updateProfile` en `PgUserRepository` con `UPDATE` dinámico solo de las columnas presentes y `RETURNING`; verificar con un spec que arma la consulta y parámetros esperados (ConnectionManager falso) y que devuelve `null` sin fila.
- [x] 1.3 Actualizar los fakes de `UserRepository` en los specs existentes (`update-user-roles.spec.ts`, `auth.use-cases.spec.ts`, etc.); verificar que `npx vitest run` compila y pasa.

## 2. Validaciones compartidas

- [x] 2.1 Extraer a `src/application/auth/validation.ts` los helpers de nombre/apellido y fecha de nacimiento no futura (con `Clock`) y usarlos desde `RegisterUser` sin cambiar su comportamiento; verificar que `auth.use-cases.spec.ts` sigue verde.

## 3. Caso de uso

- [x] 3.1 Agregar `NotAllowedToUpdateProfileError` en `src/application/users/errors.ts`.
- [x] 3.2 Crear `src/application/users/update-user-profile.ts` (`UpdateUserProfile.execute(actor, targetId, command)`): permisos (dueño o SADMIN), 404, validaciones, ubicación en terna con `locationExists`, al menos un campo, trim, devuelve `{ user, roles }`.
- [x] 3.3 Escribir `update-user-profile.spec.ts` con fakes (usuarios, roles, geo, clock) cubriendo cada escenario de `specs/user-profile/spec.md`: dueño OK, SADMIN OK, tercero 403 (exista o no), SADMIN con id inexistente 404, campo omitido intacto, `{}` 400, nombre vacío/largo, fecha futura/hoy/inexistente, terna incompleta, ubicación incoherente, trim; verificar que pasan.

## 4. HTTP

- [x] 4.1 Crear `src/usuarios/update-profile.dto.ts` (campos opcionales, mismas transformaciones y mensajes que `RegisterDto`); verificar con un spec del DTO (válido, `null` en obligatorios, campo no permitido como `email`).
- [x] 4.2 Agregar `@Patch(':usuarioId')` al `UsuariosController` (sin `@Roles`, `ParseUUIDPipe`, `requireAuth`, `@ApiOperation`) que delega y responde con `toPublicUser`; quitar el comentario de "queda para otra tarea". Verificar en `usuarios.controller.spec.ts` que no tiene metadata de roles, que delega con el actor y que el formato de respuesta es el público.
- [x] 4.3 Incluir `NotAllowedToUpdateProfileError` (403) en `UserErrorFilter`; verificar en `user-error.filter.spec.ts`.
- [x] 4.4 Cablear `UpdateUserProfile` en `UsuariosModule` (`GeoRepository`, `Clock`); verificar con `usuarios.module.spec.ts` que resuelve la inyección.

## 5. Cierre

- [x] 5.1 Confirmar que `PATCH /usuarios/:usuarioId/roles` sigue exclusivo de SADMIN (specs existentes verdes).
- [x] 5.2 Agregar la sección 8 "Edición de perfil" a `IMPLEMENTATION_PLAN.md` y retirar la frase de que el resto del perfil queda para otra tarea.
- [x] 5.3 Correr `npx vitest run`, `npx tsc --noEmit` y el lint del proyecto; verificar que todo pasa.
