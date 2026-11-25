import type { UserWithRoles } from '../application/users/update-user-roles.js';

/**
 * Respuesta de PATCH de roles: el endpoint es solo SADMIN (@Roles('SADMIN')), que necesita el
 * email para identificar al usuario. Por eso es un *-admin.presenter.ts (ver lint/README.md).
 */
export function toPublicUserRoles({ user, roles }: UserWithRoles) {
  return { id: user.id, email: user.email, roles };
}
