import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiExtension, ApiResponse } from '@nestjs/swagger';
import type { IRole } from '../domain/role/iRole.js';

export type RoleName = IRole['name'];

export const ROLES_KEY = 'roles';

/**
 * Restringe la ruta a los roles indicados (SADMIN siempre pasa).
 * También documenta en Swagger el rol exigido (`x-roles`) y el 403.
 */
export const Roles = (...roles: RoleName[]) =>
  applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    ApiExtension('x-roles', roles),
    ApiResponse({
      status: 403,
      description: `Requiere alguno de los roles: ${roles.join(', ')}. SADMIN siempre está autorizado.`,
      schema: {
        type: 'object',
        properties: {
          statusCode: { type: 'number', example: 403 },
          message: { type: 'string', example: 'No tenés permiso para esta acción' },
          error: { type: 'string', example: 'Forbidden' },
        },
      },
    }),
  );
