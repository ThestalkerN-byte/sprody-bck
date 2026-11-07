import { Body, Controller, Param, ParseUUIDPipe, Patch, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { UUID } from 'crypto';
import { UpdateUserProfile } from '../application/users/update-user-profile.js';
import { UpdateUserRoles } from '../application/users/update-user-roles.js';
import { type AuthRequest, requireAuth } from '../auth/auth-request.js';
import { toPublicUser } from '../auth/auth.presenter.js';
import { Roles } from '../auth/roles.decorator.js';
import { UpdateProfileDto } from './update-profile.dto.js';
import { UpdateRolesDto } from './update-roles.dto.js';
import { toPublicUserRoles } from './user.presenter.js';

@ApiTags('usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(
    private readonly updateUserRoles: UpdateUserRoles,
    private readonly updateUserProfile: UpdateUserProfile,
  ) {}

  @Patch(':usuarioId')
  @ApiOperation({
    summary:
      'Actualiza parcialmente el perfil (nombre, apellido, fechaNacimiento y ubicación). Solo el propio usuario o un SADMIN.',
  })
  async actualizarPerfil(
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @Body() dto: UpdateProfileDto,
    @Req() request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const { user, roles } = await this.updateUserProfile.execute(
      { userId: auth.user.id, roles: auth.roles },
      usuarioId as UUID,
      dto,
    );
    return toPublicUser(user, roles);
  }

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
