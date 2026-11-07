import { UUID } from 'crypto';
import { User } from '../../domain/abstract/users/user.js';
import { RoleRepository } from '../../domain/auth/role.repository.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import type { IRole } from '../../domain/role/iRole.js';
import { ValidationFailedError } from '../auth/errors.js';
import {
  CannotRemoveOwnSuperadminError,
  NotAllowedToUpdateRolesError,
  UserNotFoundError,
} from './errors.js';

export const VALID_ROLE_NAMES: readonly IRole['name'][] = [
  'SADMIN',
  'ADMIN',
  'SUPERVISOR',
  'JUGADOR',
  'INVITADO',
];

export interface RolesActor {
  userId: UUID;
  roles: string[];
}

export interface UserWithRoles {
  user: User;
  roles: string[];
}

export class UpdateUserRoles {
  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
  ) {}

  async execute(
    actor: RolesActor,
    targetUserId: UUID,
    roleNames: string[],
  ): Promise<UserWithRoles> {
    if (!actor.roles.includes('SADMIN')) {
      throw new NotAllowedToUpdateRolesError();
    }

    this.validate(roleNames);

    const user = await this.users.findById(targetUserId);
    if (!user) {
      throw new UserNotFoundError();
    }

    if (actor.userId === targetUserId && !roleNames.includes('SADMIN')) {
      throw new CannotRemoveOwnSuperadminError();
    }

    const ids = await this.roles.findIdsByNames(roleNames);
    const roleIds = roleNames.map((name) => ids.get(name));
    if (roleIds.some((id) => !id)) {
      throw this.invalid('Algún rol no existe');
    }

    await this.roles.replaceForUser(targetUserId, roleIds as UUID[]);
    return { user, roles: await this.roles.findNamesByUserId(targetUserId) };
  }

  private validate(roleNames: string[]): void {
    if (!Array.isArray(roleNames) || roleNames.length === 0) {
      throw this.invalid('Debe indicar al menos un rol');
    }
    if (new Set(roleNames).size !== roleNames.length) {
      throw this.invalid('Los roles no pueden repetirse');
    }
    const unknown = roleNames.find(
      (name) => !(VALID_ROLE_NAMES as readonly string[]).includes(name),
    );
    if (unknown !== undefined) {
      throw this.invalid(`Rol inválido: ${unknown}`);
    }
  }

  private invalid(message: string): ValidationFailedError {
    return new ValidationFailedError([{ field: 'roles', message }]);
  }
}
