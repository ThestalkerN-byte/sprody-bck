import { Body, Controller, Param, ParseUUIDPipe, Patch, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { UUID } from 'crypto';
import { UpdateUserProfile } from '../application/users/update-user-profile.js';
import { UpdateUserRoles } from '../application/users/update-user-roles.js';
import { type AuthRequest, requireAuth } from '../auth/auth-request.js';
import { toPublicUser } from '../auth/auth.presenter.js';
import { PublicUserResponseDto } from '../auth/dto/public-user.response.dto.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { UpdateProfileDto } from './update-profile.dto.js';
import { UpdateRolesDto } from './update-roles.dto.js';
import { UserRolesResponseDto } from './user-roles.response.dto.js';
import { toPublicUserRoles } from './user-admin.presenter.js';

@ApiBearerAuth()
@ApiTags('usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(
    private readonly updateUserRoles: UpdateUserRoles,
    private readonly updateUserProfile: UpdateUserProfile,
  ) {}

  @Patch(':usuarioId')
  @ApiOperation({
    summary: 'Actualiza parcialmente el perfil de un usuario',
    description:
      'Solo el propio usuario o un SADMIN puede modificar el perfil. Es un PATCH parcial: se envían solo los campos a cambiar, pero al menos uno. Editables: nombre, apellido, fechaNacimiento (YYYY-MM-DD, fecha pasada) y la ubicación (paisId, provinciaId y ciudadId deben enviarse juntos y ser coherentes entre sí, o ninguno). No se pueden editar el email, la contraseña ni los roles (los roles se cambian en PATCH /usuarios/{usuarioId}/roles).',
  })
  @ApiParam({ name: 'usuarioId', description: 'Identificador (UUID) del usuario a modificar' })
  @ApiOkResponse({ description: 'Perfil actualizado', type: PublicUserResponseDto })
  @ApiErrors(400, 401, 403, 404)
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
    summary: 'Reemplaza los roles de un usuario',
    description:
      'Solo SADMIN. Reemplaza la lista completa de roles del usuario (no vacía, sin repetidos; valores válidos: SADMIN, ADMIN, SUPERVISOR, JUGADOR, INVITADO). Un SADMIN no puede quitarse a sí mismo el rol SADMIN (409).',
  })
  @ApiParam({ name: 'usuarioId', description: 'Identificador (UUID) del usuario cuyos roles se reemplazan' })
  @ApiOkResponse({ description: 'Roles actualizados', type: UserRolesResponseDto })
  @ApiErrors(400, 401, 404, 409)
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
