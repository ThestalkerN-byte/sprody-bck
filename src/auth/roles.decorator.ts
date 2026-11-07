import { SetMetadata } from '@nestjs/common';
import type { IRole } from '../domain/role/iRole.js';

export type RoleName = IRole['name'];

export const ROLES_KEY = 'roles';

export const Roles = (...roles: RoleName[]) => SetMetadata(ROLES_KEY, roles);
