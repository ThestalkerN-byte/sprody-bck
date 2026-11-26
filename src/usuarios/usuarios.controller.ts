import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, Req } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { UUID } from 'crypto';
import { SearchUsers } from '../application/users/search-users.js';
import { UpdateUserProfile } from '../application/users/update-user-profile.js';
import { UpdateUserRoles } from '../application/users/update-user-roles.js';
import { type AuthRequest, requireAuth } from '../auth/auth-request.js';
import { toPublicUser } from '../auth/auth.presenter.js';
import { PublicUserResponseDto } from '../auth/dto/public-user.response.dto.js';
import { Roles } from '../auth/roles.decorator.js';
import { CupoDiario } from '../infrastructure/http/user-throttler.guard.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { UpdateProfileDto } from './update-profile.dto.js';
import { UpdateRolesDto } from './update-roles.dto.js';
import { UserRolesResponseDto } from './user-roles.response.dto.js';
import { toPublicUserRoles } from './user-admin.presenter.js';
import { SearchUsersQueryDto } from './search-users.query.dto.js';
import { toUserSearchResponse } from './user-search-admin.presenter.js';
import { UserSearchResponseDto } from './user-search.response.dto.js';

/** Búsquedas de usuarios por minuto: más estricto que los listados porque devuelve datos personales. */
export const BUSQUEDAS_USUARIOS_POR_MINUTO = 30;
/** Búsquedas de usuarios por día y por usuario: frena el barrido por prefijos ("aaa".."zzz"). */
export const BUSQUEDAS_USUARIOS_POR_DIA = 300;

@ApiBearerAuth()
@ApiTags('usuarios')
@Controller('usuarios')
export class UsuariosController {
  constructor(
    private readonly updateUserRoles: UpdateUserRoles,
    private readonly updateUserProfile: UpdateUserProfile,
    private readonly searchUsers: SearchUsers,
  ) {}

  @Get()
  @Roles('ADMIN')
  @Throttle({ default: { limit: BUSQUEDAS_USUARIOS_POR_MINUTO, ttl: 60_000 } })
  @CupoDiario(BUSQUEDAS_USUARIOS_POR_DIA)
  @ApiOperation({
    summary: 'Buscador general de usuarios',
    description:
      'Para encontrar un usuario registrado, por ejemplo para asignarlo como supervisor (POST /torneos/{torneoId}/supervisores recibe su id). Solo ADMIN y SADMIN. `busqueda` es obligatoria (3 a 100 caracteres). No hay paginado ni total: si `hayMas` es true, afiná la búsqueda. El usuario que busca nunca aparece en los resultados.\n\n' +
      '**SADMIN**: busca cualquier parte del email, nombre, apellido o "nombre apellido", incluye usuarios inactivos y devuelve email, roles, activo y supervisaTorneoId. `limit` hasta 20.\n\n' +
      '**ADMIN**: busca el email completo (sin distinguir mayúsculas) o el comienzo de "nombre apellido" (ej. "Juan Pé"), solo usuarios activos. No se puede buscar solo por apellido: "Pérez" no encuentra a "Juan Pérez". Devuelve id, nombre y apellido; el email solo si se buscó completo. `limit` se recorta a 10. Las búsquedas de ADMIN quedan registradas en el log de auditoría (sin el texto buscado).\n\n' +
      'Orden: email exacto, email que empieza con el texto (solo SADMIN), nombre o apellido que empieza con el texto (solo SADMIN) o "nombre apellido" que empieza con el texto y, por último, el resto (solo SADMIN).\n\n' +
      'Límites **por usuario** (no por IP): 30 búsquedas por minuto y 300 por día. Al superarlos responde 429.',
  })
  @ApiOkResponse({ description: 'Usuarios encontrados', type: UserSearchResponseDto })
  @ApiErrors(400, 401, 403, 429)
  async buscar(@Query() query: SearchUsersQueryDto, @Req() request: AuthRequest) {
    const auth = requireAuth(request);
    const result = await this.searchUsers.execute(
      { userId: auth.user.id, roles: auth.roles },
      { text: query.busqueda, limit: query.limit },
    );
    return toUserSearchResponse(result);
  }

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
