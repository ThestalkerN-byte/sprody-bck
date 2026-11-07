import { Body, Controller, Param, ParseUUIDPipe, Patch, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UUID } from 'crypto';
import { UpdateUserRoles } from '../application/users/update-user-roles.js';
import { type AuthRequest, requireAuth } from '../auth/auth-request.js';
import { Roles } from '../auth/roles.decorator.js';
import { UpdateRolesDto } from './update-roles.dto.js';
import { toPublicUserRoles } from './user.presenter.js';

// PATCH /usuarios/:id para otros campos del perfil queda para otra tarea.
@ApiTags('usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly updateUserRoles: UpdateUserRoles) {}

  @Patch(':usuarioId/roles')
  @Roles('SADMIN')
  @ApiOperation({
    summary:
      'Reemplaza los roles de un usuario (solo SADMIN). Un SADMIN no puede quitarse a sí mismo el rol SADMIN.',
  })
  async actualizarRoles(
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @Body() dto: UpdateRolesDto,
    @Req() request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const result = await this.updateUserRoles.execute(
      { userId: auth.user.id, roles: auth.roles },
      usuarioId as UUID,
      dto.roles,
    );
    return toPublicUserRoles(result);
  }
}
