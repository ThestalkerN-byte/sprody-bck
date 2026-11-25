import type { UserWithRoles } from '../application/users/update-user-roles.js';

/** Respuesta de PATCH de roles: el endpoint es solo SADMIN (@Roles('SADMIN')). */
export function toPublicUserRoles({ user, roles }: UserWithRoles) {
  // oxlint-disable-next-line sprody/no-sensitive-in-presenter -- solo lo ve SADMIN, que necesita identificar al usuario
  return { id: user.id, email: user.email, roles };
}
