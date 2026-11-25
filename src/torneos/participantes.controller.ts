import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { UUID } from 'crypto';
import { FinishTournament } from '../application/tournaments/finish-tournament.js';
import { ListParticipants } from '../application/tournaments/list-participants.js';
import {
  LeaveTournament,
  RemoveParticipant,
} from '../application/tournaments/remove-participant.js';
import { type TournamentActor } from '../application/tournaments/tournament-access.js';
import { type AuthRequest, requireAuth } from '../auth/auth-request.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { ListParticipantsQueryDto } from './dto/list-participants.query.dto.js';
import { AdminParticipantPageResponseDto } from './dto/participant.response.dto.js';
import { toAdminParticipantPage } from './participant-admin.presenter.js';
import { ESCRITURAS_POR_MINUTO } from './partidos.controller.js';
import { LISTADO_POR_MINUTO } from './torneos.controller.js';

function actorOf(request: AuthRequest): TournamentActor {
  const auth = requireAuth(request);
  return { userId: auth.user.id, roles: auth.roles };
}

/** Participantes confirmados (backoffice), bajas y cierre del torneo. */
@ApiTags('torneos')
@ApiBearerAuth()
@Controller('torneos')
export class ParticipantesController {
  constructor(
    private readonly listParticipants: ListParticipants,
    private readonly removeParticipant: RemoveParticipant,
    private readonly leaveTournament: LeaveTournament,
    private readonly finishTournament: FinishTournament,
  ) {}

  @Get(':torneoId/participantes')
  @Roles('ADMIN', 'SUPERVISOR')
  // La búsqueda incluye email por subcadena: se limita aunque la ruta sea solo para gestores.
  @Throttle({ default: { limit: LISTADO_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Participantes confirmados',
    description:
      'Listado paginado de los participantes del torneo para el backoffice, del ingreso más reciente al más viejo. ' +
      'Solo SADMIN, el organizador o un supervisor de ese torneo (si no, 403; los participantes ven el ranking en /posiciones). ' +
      'Incluye el email de cada participante. `busqueda` encuentra por parte del nombre, apellido o email. ' +
      `Máximo ${LISTADO_POR_MINUTO} pedidos por minuto por IP (429).`,
  })
  @ApiParam({ name: 'torneoId', format: 'uuid', description: 'Identificador del torneo' })
  @ApiOkResponse({ type: AdminParticipantPageResponseDto, description: 'Página de participantes' })
  @ApiErrors(400, 401, 403, 404, 429)
  async participantes(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Query() query: ListParticipantsQueryDto,
    @Req() request: AuthRequest,
  ) {
    const page = await this.listParticipants.execute(actorOf(request), torneoId as UUID, {
      page: query.page,
      limit: query.limit,
      search: query.busqueda,
    });
    return toAdminParticipantPage(page);
  }

  // Va antes de `:usuarioId`: si no, 'me' llegaría a ParseUUIDPipe y respondería 400.
  @Delete(':torneoId/participantes/me')
  @HttpCode(204)
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Abandonar el torneo',
    description:
      'El usuario autenticado deja de participar del torneo. Solo antes del primer partido jugado (si no, 409). ' +
      'El organizador no puede abandonar su torneo (409). Responde 404 si no participaba y 409 si el torneo está finalizado. ' +
      'Sus pronósticos se conservan (si vuelve a entrar, recupera sus puntos) y se recalculan los puestos de los demás.',
  })
  @ApiParam({ name: 'torneoId', format: 'uuid', description: 'Identificador del torneo' })
  @ApiNoContentResponse({ description: 'Abandonó el torneo (sin contenido)' })
  @ApiErrors(400, 401, 404, 409, 429)
  async abandonar(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Req() request: AuthRequest,
  ): Promise<void> {
    await this.leaveTournament.execute(actorOf(request), torneoId as UUID);
  }

  @Delete(':torneoId/participantes/:usuarioId')
  @HttpCode(204)
  @Roles('ADMIN')
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Dar de baja a un participante',
    description:
      'Saca a un participante del torneo. Solo el organizador o SADMIN (un supervisor no puede: 403). ' +
      'Al organizador no se lo puede dar de baja (409). Responde 404 si el usuario no participaba y 409 si el torneo está finalizado. ' +
      'Es una expulsión: queda registrada y esa persona no puede volver a unirse, ni por alta directa ni por solicitud (409). ' +
      'Sus pronósticos se conservan y se recalculan los puestos y premios de los demás. ' +
      'Abandonar por cuenta propia (`DELETE .../participantes/me`) no es una expulsión.',
  })
  @ApiParam({ name: 'torneoId', format: 'uuid', description: 'Identificador del torneo' })
  @ApiParam({ name: 'usuarioId', format: 'uuid', description: 'Usuario a dar de baja' })
  @ApiNoContentResponse({ description: 'Participante dado de baja (sin contenido)' })
  @ApiErrors(400, 401, 403, 404, 409, 429)
  async darDeBaja(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @Req() request: AuthRequest,
  ): Promise<void> {
    await this.removeParticipant.execute(actorOf(request), torneoId as UUID, usuarioId as UUID);
  }

  @Patch(':torneoId/finalizar')
  @HttpCode(204)
  @Roles('ADMIN')
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Finalizar el torneo',
    description:
      'Marca el torneo como finalizado. Solo el organizador o SADMIN (si no, 403). ' +
      'Exige que no queden partidos pendientes (409) y responde 409 si ya estaba finalizado. ' +
      'Las solicitudes de ingreso pendientes quedan rechazadas en la misma operación. ' +
      'Un torneo sin partidos también se puede finalizar. ' +
      'Es definitivo: después no se admiten altas, solicitudes, bajas, supervisores, links de invitación, pronósticos, resultados, cambios de fixture ni ediciones (409).',
  })
  @ApiParam({ name: 'torneoId', format: 'uuid', description: 'Identificador del torneo' })
  @ApiNoContentResponse({ description: 'Torneo finalizado (sin contenido)' })
  @ApiErrors(400, 401, 403, 404, 409, 429)
  async finalizar(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Req() request: AuthRequest,
  ): Promise<void> {
    await this.finishTournament.execute(actorOf(request), torneoId as UUID);
  }
}
