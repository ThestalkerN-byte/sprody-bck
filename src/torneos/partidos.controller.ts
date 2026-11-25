import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { UUID } from 'crypto';
import { AddTournamentTeam } from '../application/tournaments/add-tournament-team.js';
import { CreateMatch } from '../application/tournaments/create-match.js';
import { ListMatches } from '../application/tournaments/list-matches.js';
import { ListTournamentTeams } from '../application/tournaments/list-tournament-teams.js';
import { UpdateMatch } from '../application/tournaments/update-match.js';
import { type TournamentActor } from '../application/tournaments/tournament-access.js';
import { type AuthRequest, requireAuth } from '../auth/auth-request.js';
import { OptionalAuth } from '../auth/optional-auth.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import {
  MatchdayResponseDto,
  MatchResponseDto,
  TeamResponseDto,
} from './dto/fixture.response.dto.js';
import { ListMatchesQueryDto } from './dto/list-matches.query.dto.js';
import { CreateMatchDto, UpdateMatchDto } from './dto/match.dto.js';
import { toMatchday, toPublicMatch, toPublicTeam } from './fixture.presenter.js';
import { LISTADO_POR_MINUTO } from './torneos.controller.js';

/** Escrituras por minuto por IP en fixture, pronósticos y resultados. */
export const ESCRITURAS_POR_MINUTO = 30;

const TORNEO_PARAM = { name: 'torneoId', format: 'uuid', description: 'Identificador del torneo' };
const PARTIDO_PARAM = { name: 'partidoId', format: 'uuid', description: 'Identificador del partido' };

function actorOf(request: AuthRequest): TournamentActor {
  const auth = requireAuth(request);
  return { userId: auth.user.id, roles: auth.roles };
}

function optionalActor(request: AuthRequest): TournamentActor | null {
  const auth = request.auth;
  return auth ? { userId: auth.user.id, roles: auth.roles } : null;
}

function toDate(value: string | null | undefined): Date | null | undefined {
  return typeof value === 'string' ? new Date(value) : value;
}

@ApiTags('fixture')
@ApiBearerAuth()
@Controller('torneos')
export class PartidosController {
  constructor(
    private readonly addTeam: AddTournamentTeam,
    private readonly listTeams: ListTournamentTeams,
    private readonly createMatch: CreateMatch,
    private readonly updateMatch: UpdateMatch,
    private readonly listMatches: ListMatches,
  ) {}

  @Post(':torneoId/equipos')
  @Roles('ADMIN', 'SUPERVISOR')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Agregar equipo al torneo',
    description:
      'Suma un equipo por nombre (se reutiliza si ya existe en otro torneo). ' +
      'Solo el organizador, un supervisor de ese torneo o SADMIN. ' +
      '409 si el nombre ya está en el torneo (sin distinguir mayúsculas). ' +
      `Máximo ${ESCRITURAS_POR_MINUTO} escrituras por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiCreatedResponse({ type: TeamResponseDto, description: 'Equipo del torneo' })
  @ApiErrors(400, 401, 404, 409, 429)
  async agregarEquipo(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Body() body: CreateTeamDto,
    @Req() request: AuthRequest,
  ) {
    const team = await this.addTeam.execute(actorOf(request), torneoId as UUID, body.nombre);
    return toPublicTeam(team);
  }

  @Get(':torneoId/equipos')
  @OptionalAuth()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: LISTADO_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Listar equipos del torneo',
    description:
      'Equipos del torneo ordenados por nombre. Misma visibilidad que las posiciones: ' +
      'un torneo público lo ve cualquiera; uno privado, SADMIN, organizador, supervisores y participantes (si no, 403). ' +
      `Máximo ${LISTADO_POR_MINUTO} pedidos por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiOkResponse({ type: [TeamResponseDto], description: 'Equipos del torneo' })
  @ApiErrors(400, 403, 404, 429)
  async equipos(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Req() request: AuthRequest,
  ) {
    const teams = await this.listTeams.execute(optionalActor(request), torneoId as UUID);
    return teams.map(toPublicTeam);
  }

  @Post(':torneoId/rondas/:numero/partidos')
  @Roles('ADMIN', 'SUPERVISOR')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Crear partido en una fecha',
    description:
      'Crea un partido pendiente entre dos equipos del torneo en la fecha (ronda) indicada. ' +
      'Solo el organizador, un supervisor de ese torneo o SADMIN. ' +
      '404 si la fecha o algún equipo no son del torneo; 409 si un equipo ya juega en esa fecha. ' +
      `Máximo ${ESCRITURAS_POR_MINUTO} escrituras por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiParam({ name: 'numero', type: Number, description: 'Número de fecha (ronda), desde 1' })
  @ApiCreatedResponse({ type: MatchResponseDto, description: 'Partido creado' })
  @ApiErrors(400, 401, 404, 409, 429)
  async crearPartido(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Param('numero', ParseIntPipe) numero: number,
    @Body() body: CreateMatchDto,
    @Req() request: AuthRequest,
  ) {
    const match = await this.createMatch.execute(actorOf(request), torneoId as UUID, {
      round: numero,
      homeTeamId: body.localId as UUID,
      awayTeamId: body.visitanteId as UUID,
      date: toDate(body.fecha) ?? null,
    });
    return toPublicMatch(match);
  }

  @Patch(':torneoId/partidos/:partidoId')
  @Roles('ADMIN', 'SUPERVISOR')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Editar partido',
    description:
      'Cambia equipos o fecha de un partido. Solo si está pendiente y todavía no tiene pronósticos (si no, 409). ' +
      'Solo el organizador, un supervisor de ese torneo o SADMIN. Un partido de otro torneo responde 404. ' +
      `Máximo ${ESCRITURAS_POR_MINUTO} escrituras por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiParam(PARTIDO_PARAM)
  @ApiOkResponse({ type: MatchResponseDto, description: 'Partido editado' })
  @ApiErrors(400, 401, 404, 409, 429)
  async editarPartido(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Param('partidoId', ParseUUIDPipe) partidoId: string,
    @Body() body: UpdateMatchDto,
    @Req() request: AuthRequest,
  ) {
    const match = await this.updateMatch.execute(
      actorOf(request),
      torneoId as UUID,
      partidoId as UUID,
      {
        homeTeamId: body.localId as UUID | undefined,
        awayTeamId: body.visitanteId as UUID | undefined,
        date: toDate(body.fecha),
      },
    );
    return toPublicMatch(match);
  }

  @Get(':torneoId/partidos')
  @OptionalAuth()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: LISTADO_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Fixture por fecha',
    description:
      'Todos los partidos de una jornada (fecha). La paginación es por jornada: `meta.jornadas` lista todas ' +
      'para armar el selector ◀ Fecha N ▶. Sin `jornada` se devuelve la primera con partidos pendientes. ' +
      'Misma visibilidad que las posiciones (privado: SADMIN, organizador, supervisores y participantes; si no, 403). ' +
      '404 si la jornada no existe. ' +
      `Máximo ${LISTADO_POR_MINUTO} pedidos por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiOkResponse({ type: MatchdayResponseDto, description: 'Partidos de la jornada' })
  @ApiErrors(400, 403, 404, 429)
  async partidos(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Query() query: ListMatchesQueryDto,
    @Req() request: AuthRequest,
  ) {
    const view = await this.listMatches.execute(
      optionalActor(request),
      torneoId as UUID,
      query.jornada ?? null,
    );
    return toMatchday(view);
  }
}
