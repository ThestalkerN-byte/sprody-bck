## Context

- `UsuariosController` ya tiene `PATCH :usuarioId/roles` (`@Roles('SADMIN')`) y deja anotado que el resto del perfil queda pendiente. Hay `UsuariosModule` con `UserRepository`/`RoleRepository` y `UserErrorFilter` registrado globalmente en `main.ts`, junto a `AuthErrorFilter` (que ya traduce `ValidationFailedError` a 400 `{message:'Datos inválidos', errors}`).
- `ValidationPipe` global usa `whitelist`, `forbidNonWhitelisted` y `transform`; por eso un campo no declarado en el DTO da 400.
- `UserRepository` solo tiene `findByEmail`, `findById`, `insert`, `updatePassword`. `User` es inmutable (todos `readonly`).
- Las validaciones del registro están inline en `RegisterUser`, apoyadas en helpers de `src/application/auth/validation.ts` (`pushRequired`, `pushMaxLength`, `parseBirthDate`, `formatDate`, `throwIfErrors`) y en `GeoRepository.locationExists`. `Clock` es inyectable.
- La tabla `usuarios` ya tiene el trigger `usuarios_set_updated_at` y los CHECKs de nombre/apellido/fecha_nacimiento.
- Ver `proposal.md` (Supuestos) y `specs/user-profile/spec.md` para el comportamiento.

## Goals / Non-Goals

**Goals:**
- Ruta `PATCH /usuarios/:usuarioId` con arquitectura limpia, igual que el resto: caso de uso sin Nest, puerto + repo Pg, controller/DTO finos, errores vía filtro.
- Reutilizar las validaciones del registro sin duplicar reglas.

**Non-Goals:**
- Cambio de email, contraseña, roles, `activo` y `debe_cambiar_password` (cada uno tiene o tendrá su flujo).
- Revocar sesiones o desactivar cuentas (implicaría tocar `sesiones` y los guards; propuesto como cambio aparte).
- Subida de avatar, auditoría de cambios, migraciones de base.

## Decisions

1. **Autorización en el caso de uso, no con `@Roles`.** `RolesGuard` solo conoce roles, no la propiedad del recurso. La ruta queda solo con el JWT guard global; `UpdateUserProfile.execute(actor, targetId, command)` permite si `actor.userId === targetId` o `actor.roles` incluye `SADMIN`, y si no lanza `NotAllowedToUpdateProfileError` (403). Alternativa descartada: guard dedicado de propiedad; agrega una pieza Nest para una sola regla que además hay que testear con el caso de uso.
2. **Orden de chequeos: permisos antes que existencia.** Primero 403 (no-dueño y no SADMIN), después `findById` y 404. Evita que un usuario común distinga cuentas existentes de inexistentes.
3. **Extraer las validaciones comunes.** Se agregaron a `src/application/auth/validation.ts` los helpers `pushName` (nombre/apellido recortado, no vacío y máx. 120) y `parsePastBirthDate` (fecha válida y anterior a hoy, con el día provisto por `Clock`). `RegisterUser` los consume (refactor sin cambio de comportamiento, cubierto por `auth.use-cases.spec.ts`) y `UpdateUserProfile` también. Alternativa: copiar el código; descartada por riesgo de divergencia. `RegisterUser` consume los mismos helpers sin cambio de comportamiento (cubierto por `auth.use-cases.spec.ts`).
4. **PATCH parcial con comando de campos opcionales.** `UpdateProfileCommand` = `{ nombre?, apellido?, fechaNacimiento?, paisId?, provinciaId?, ciudadId? }`. `undefined` = no tocar; `null`/vacío en nombre, apellido o fecha = 400 (`Es obligatorio`). Se exige al menos un campo (400 con un error genérico `{ field: 'perfil', message: 'Indicá al menos un campo para modificar' }`). Ubicación: si viene alguno de los tres IDs, se exigen los tres (`pushPlace` para los faltantes) y luego `locationExists` (error `ciudad: La ubicación no es válida`, igual que el registro).
5. **Puerto: `UserRepository.updateProfile(id, patch): Promise<User | null>`** con `patch` = `{ name?, lastName?, birthDate?, countryId?, provinceId?, cityId? }`. `PgUserRepository` arma el `UPDATE ... SET` solo con las columnas presentes (consulta parametrizada, nombres de columna fijos del código, nunca del input) y `RETURNING ${USER_COLUMNS}`; devuelve `null` si no hay fila. `updated_at` lo pone el trigger. Alternativa: `update(user: User)` reescribiendo todo el registro; descartada porque podría pisar `password_hash` o `activo` con datos viejos si hay concurrencia.
6. **Roles en la respuesta.** El caso de uso devuelve `UserWithRoles` (`{ user, roles }`) usando `RoleRepository.findNamesByUserId`, y el controller responde con `toPublicUser` de `auth.presenter` (mismo formato que login). Se importa desde `src/auth/auth.presenter.ts`; el acoplamiento usuarios -> auth se aceptó por ahora y podría resolverse con un presenter compartido.
7. **DTO `UpdateProfileDto`** en `src/usuarios/update-profile.dto.ts`, todos `@IsOptional()`, mismos `@Transform(trim)`, `@MaxLength(120)`, `@Matches(YYYY-MM-DD)` y `toPlaceId` que `RegisterDto` (se exportaron `trimString` y `toPlaceId` desde `register.dto.ts` para reutilizarlas, sin moverlas). `@IsOptional()` deja pasar `null`: para nombre/apellido/fecha se rechaza `null` con `@ValidateIf((_, v) => v !== undefined)` o en el caso de uso (la red de seguridad es el caso de uso, que valida igual).
8. **Errores.** Nuevo `NotAllowedToUpdateProfileError` (403) en `src/application/users/errors.ts`; se agrega al `@Catch` y al mapeo de `UserErrorFilter`. `UserNotFoundError` (404) y `ValidationFailedError` (400, `AuthErrorFilter`) ya existen.
9. **Cableado.** `UsuariosModule` agrega provider `UpdateUserProfile` por factory con `UserRepository`, `RoleRepository`, `GeoRepository` y `Clock`; `UsuariosModule` importa `GeoModule` (que ya exporta `GeoRepository`) y provee `Clock` con `SystemClock`, igual que `AuthModule`.

## Risks / Trade-offs

- [Un refactor de validaciones podría alterar el registro] -> Cubierto por los tests de auth existentes; se corre la suite completa antes de cerrar.
- [Fakes de `UserRepository` en specs dejan de compilar al sumar el método abstracto] -> Actualizar todos los fakes (`update-user-roles.spec.ts`, `auth.use-cases.spec.ts`, otros que extiendan `UserRepository`).
- [Un SADMIN puede modificar datos ajenos sin traza] -> Aceptado; auditoría fuera de alcance.
- [Cambiar la ubicación no re-valida contra datos externos más allá de `locationExists`] -> Igual que en el registro.
- [Chequear permisos antes que existencia le da 403 a un id inexistente para no-SADMIN] -> Es deliberado (ver decisión 2).

## Open Questions

- ¿SADMIN puede cambiar `activo`? Fuera de este cambio (ver proposal).

## Ajustes durante la implementación

- **Validación del DTO**: `@ValidateIf` valida cada campo solo si fue enviado, así que `null` y vacío en `nombre`, `apellido` o `fechaNacimiento` dan 400 desde el DTO; el caso de uso los revalida igual.
- **Cableado**: la duda de la decisión 9 quedó resuelta con `GeoModule` + `SystemClock`.
- **Fakes**: `update-user-roles.spec.ts` y `auth.use-cases.spec.ts` sumaron `updateProfile` a sus fakes de `UserRepository`.
- **Verificación real**: `PATCH /usuarios/:id` se probó contra una base PostgreSQL local descartable: edición propia, edición por `SADMIN`, 403 sobre perfil ajeno, 400 por email, body vacío, fecha futura y ubicación incompleta, y ubicación válida; el cambio persiste en la base.
