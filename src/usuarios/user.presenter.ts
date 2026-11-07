import type { UserWithRoles } from '../application/users/update-user-roles.js';

export function toPublicUserRoles({ user, roles }: UserWithRoles) {
  return { id: user.id, email: user.email, roles };
}
