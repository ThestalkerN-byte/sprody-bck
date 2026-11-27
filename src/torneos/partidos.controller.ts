import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { UUID } from 'crypto';
import { AddTournamentTeam } from '../application/tournaments/add-tournament-team.js';
import { CreateMatch } from '../application/tournaments/create-match.js';
import { DeleteMatch } from '../application/tournaments/delete-match.js';
import { ListMatches } from '../application/tournaments/list-matches.js';
import { RemoveTournamentTeam } from '../application/tournaments/remove-tournament-team.js';
import { ListTournamentTeams } from '../application/tournaments/list-tournament-teams.js';
import { UpdateMatch } from '../application/tournaments/update-match.js';
import { UpsertPrediction } from '../application/tournaments/upsert-prediction.js';
import { UpsertPredictionsBulk } from '../application/tournaments/upsert-predictions-bulk.js';
import { ListMyPredictions } from '../application/tournaments/list-my-predictions.js';
import { RecordMatchResult } from '../application/tournaments/record-match-result.js';
import {
  BulkPredictionDto,
  MatchResultDto,
  MyPredictionsQueryDto,
  UpsertPredictionDto,
} from './dto/prediction.dto.js';
import {
  BulkPredictionResponseDto,
  MatchResultResponseDto,
  MyPredictionsResponseDto,
  PredictionResponseDto,
} from './dto/prediction.response.dto.js';
import { toMatchResult, toMyPredictions, toPublicPrediction } from './prediction.presenter.js';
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
import { CreateMatchDto, DeleteMatchQueryDto, UpdateMatchDto } from './dto/match.dto.js';
import { toMatchday, toPublicMatch, toPublicTeam } from './fixture.presenter.js';
import { LISTADO_POR_MINUTO } from './torneos.controller.js';

/** Escrituras por minuto por IP en fixture, pronósticos y resultados. */
export const ESCRITURAS_POR_MINUTO = 30;

const TORNEO_PARAM = { name: 'torneoId', format: 'uuid', description: 'Identificador del torneo' };
const EQUIPO_PARAM = { name: 'equipoId', format: 'uuid', description: 'Identificador del equipo en el torneo' };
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

@ApiTags('fixture y pronósticos')
@ApiBearerAuth()
@Controller('torneos')
export class PartidosController {
  constructor(
    private readonly addTeam: AddTournamentTeam,
    private readonly listTeams: ListTournamentTeams,
    private readonly createMatch: CreateMatch,
    private readonly updateMatch: UpdateMatch,
    private readonly listMatches: ListMatches,
    private readonly upsertPrediction: UpsertPrediction,
    private readonly upsertPredictionsBulk: UpsertPredictionsBulk,
    private readonly listMyPredictions: ListMyPredictions,
    private readonly recordResult: RecordMatchResult,
    private readonly deleteMatch: DeleteMatch,
    private readonly removeTeam: RemoveTournamentTeam,
  ) {}

  @Post(':torneoId/equipos')
  @Roles('ADMIN', 'SUPERVISOR')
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

  @Delete(':torneoId/equipos/:equipoId')
  @HttpCode(204)
  @Roles('ADMIN', 'SUPERVISOR')
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Quitar equipo del torneo',
    description:
      'Quita un equipo del torneo y responde 204 sin cuerpo. El equipo sigue disponible para otros torneos. ' +
      'Solo el organizador, un supervisor de ese torneo o SADMIN (si no, 403). Un equipo de otro torneo responde 404. ' +
      'Si el equipo juega algún partido del torneo responde 409 con `motivo: "equipo_con_partidos"` y `partidos` ' +
      '(la cantidad): hay que eliminar o editar esos partidos antes. Un torneo finalizado responde 409 ' +
      '(`motivo: "torneo_finalizado"`). ' +
      `Máximo ${ESCRITURAS_POR_MINUTO} escrituras por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiParam(EQUIPO_PARAM)
  @ApiNoContentResponse({ description: 'Equipo quitado del torneo' })
  @ApiErrors(400, 401, 403, 404, 409, 429)
  async quitarEquipo(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Param('equipoId', ParseUUIDPipe) equipoId: string,
    @Req() request: AuthRequest,
  ): Promise<void> {
    await this.removeTeam.execute(actorOf(request), torneoId as UUID, equipoId as UUID);
  }

  @Get(':torneoId/equipos')
  @OptionalAuth()
  // La respuesta depende de quién mira (en GET /torneos, costo y alias solo con sesión): ningún
  // caché la reusa para otra sesión ni para un anónimo.
  @Header('Cache-Control', 'private, no-cache')
  @Header('Vary', 'Origin, Authorization, Cookie')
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

  @Delete(':torneoId/partidos/:partidoId')
  @HttpCode(204)
  @Roles('ADMIN', 'SUPERVISOR')
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Eliminar partido',
    description:
      'Elimina un partido pendiente del fixture y responde 204 sin cuerpo. La fecha (ronda) no se borra aunque quede vacía. ' +
      'Solo el organizador, un supervisor de ese torneo o SADMIN (si no, 403). Un partido de otro torneo responde 404. ' +
      'Si el partido tiene pronósticos responde 409 con `motivo: "con_pronosticos"` y `pronosticos` (la cantidad), salvo ' +
      'con `borrarPronosticos=true`, que los borra y recalcula la tabla de posiciones en la misma transacción. ' +
      'Un partido jugado no se puede eliminar (409, `motivo: "partido_jugado"`); un torneo finalizado tampoco ' +
      '(409, `motivo: "torneo_finalizado"`). ' +
      `Máximo ${ESCRITURAS_POR_MINUTO} escrituras por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiParam(PARTIDO_PARAM)
  @ApiQuery({
    name: 'borrarPronosticos',
    required: false,
    type: Boolean,
    description: 'true para confirmar que se borren los pronósticos del partido. Default false.',
  })
  @ApiNoContentResponse({ description: 'Partido eliminado' })
  @ApiErrors(400, 401, 403, 404, 409, 429)
  async eliminarPartido(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Param('partidoId', ParseUUIDPipe) partidoId: string,
    @Query() query: DeleteMatchQueryDto,
    @Req() request: AuthRequest,
  ): Promise<void> {
    await this.deleteMatch.execute(
      actorOf(request),
      torneoId as UUID,
      partidoId as UUID,
      query.borrarPronosticos === true,
    );
  }

  @Get(':torneoId/partidos')
  @OptionalAuth()
  // La respuesta depende de quién mira (en GET /torneos, costo y alias solo con sesión): ningún
  // caché la reusa para otra sesión ni para un anónimo.
  @Header('Cache-Control', 'private, no-cache')
  @Header('Vary', 'Origin, Authorization, Cookie')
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

  @Put(':torneoId/partidos/:partidoId/pronostico')
  @Roles('JUGADOR', 'SUPERVISOR')
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Cargar o editar mi pronóstico',
    description:
      'Crea o edita (idempotente) el pronóstico de un partido. El jugador debe participar del torneo (si no, 403). ' +
      'Un supervisor de ESE torneo puede cargarlo a nombre de un participante con `usuarioId`. ' +
      'Cierre: lo primero entre el inicio del partido y la fecha límite del torneo (hora del servidor); ' +
      'un partido jugado o cerrado responde 409. Editar no cambia la fecha de creación, que desempata el ranking. ' +
      'Un partido de otro torneo responde 404. ' +
      `Máximo ${ESCRITURAS_POR_MINUTO} escrituras por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiParam(PARTIDO_PARAM)
  @ApiOkResponse({ type: PredictionResponseDto, description: 'Pronóstico guardado' })
  @ApiErrors(400, 401, 404, 409, 429)
  async pronosticar(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Param('partidoId', ParseUUIDPipe) partidoId: string,
    @Body() body: UpsertPredictionDto,
    @Req() request: AuthRequest,
  ) {
    const saved = await this.upsertPrediction.execute(
      actorOf(request),
      torneoId as UUID,
      partidoId as UUID,
      {
        home: body.marcadorLocal,
        away: body.marcadorVisitante,
        userId: body.usuarioId as UUID | undefined,
      },
    );
    return toPublicPrediction(saved);
  }

  @Put(':torneoId/pronosticos')
  @Roles('JUGADOR')
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Cargar varios pronósticos',
    description:
      'Crea o edita hasta 50 pronósticos propios en una sola operación (por ejemplo, una jornada). Todo o nada: ' +
      'si algún partido no es del torneo responde 404, y si alguno ya cerró responde 409; en ambos casos ' +
      '`detalles` lista `{ partidoId, motivo }` y no se guarda ninguno. Partidos repetidos: 400. ' +
      `Máximo ${ESCRITURAS_POR_MINUTO} escrituras por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiOkResponse({ type: BulkPredictionResponseDto, description: 'Pronósticos guardados' })
  @ApiErrors(400, 401, 404, 409, 429)
  async pronosticarVarios(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Body() body: BulkPredictionDto,
    @Req() request: AuthRequest,
  ) {
    const saved = await this.upsertPredictionsBulk.execute(
      actorOf(request),
      torneoId as UUID,
      body.pronosticos.map((p) => ({
        matchId: p.partidoId as UUID,
        home: p.marcadorLocal,
        away: p.marcadorVisitante,
      })),
    );
    return { items: saved.map(toPublicPrediction) };
  }

  @Get(':torneoId/pronosticos/mios')
  @Roles('JUGADOR')
  @ApiOperation({
    summary: 'Mis pronósticos',
    description:
      'Partidos de la jornada (o de todo el torneo, hasta 500) con el pronóstico propio si existe, para armar la grilla. ' +
      'Solo devuelve los pronósticos del usuario del token: nunca los de otros jugadores. ' +
      'Requiere participar del torneo (si no, 403).',
  })
  @ApiParam(TORNEO_PARAM)
  @ApiOkResponse({ type: MyPredictionsResponseDto, description: 'Partidos con mi pronóstico' })
  @ApiErrors(400, 401, 404)
  async misPronosticos(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Query() query: MyPredictionsQueryDto,
    @Req() request: AuthRequest,
  ) {
    const items = await this.listMyPredictions.execute(
      actorOf(request),
      torneoId as UUID,
      query.jornada ?? null,
    );
    return toMyPredictions(items);
  }

  @Patch(':torneoId/partidos/:partidoId/resultado')
  @Roles('ADMIN', 'SUPERVISOR')
  @Throttle({ default: { limit: ESCRITURAS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Cargar o corregir resultado',
    description:
      'Carga el marcador final, marca el partido como jugado, puntúa cada pronóstico con las reglas del torneo y ' +
      'recalcula la tabla de posiciones, todo en una transacción. Volver a enviarlo corrige el resultado y recalcula todo; ' +
      'el mismo marcador no cambia nada. Solo el organizador, un supervisor de ese torneo o SADMIN. ' +
      'Antes de que empiece el partido responde 409. Un partido sin fecha solo admite resultado cuando venció la ' +
      'fecha límite de pronósticos del torneo (si no, 409: los pronósticos seguirían abiertos). ' +
      'Un partido de otro torneo responde 404. ' +
      `Máximo ${ESCRITURAS_POR_MINUTO} escrituras por minuto por IP (429).`,
  })
  @ApiParam(TORNEO_PARAM)
  @ApiParam(PARTIDO_PARAM)
  @ApiOkResponse({ type: MatchResultResponseDto, description: 'Resultado cargado' })
  @ApiErrors(400, 401, 404, 409, 429)
  async cargarResultado(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Param('partidoId', ParseUUIDPipe) partidoId: string,
    @Body() body: MatchResultDto,
    @Req() request: AuthRequest,
  ) {
    const result = await this.recordResult.execute(
      actorOf(request),
      torneoId as UUID,
      partidoId as UUID,
      { home: body.marcadorLocal, away: body.marcadorVisitante },
    );
    return toMatchResult(result);
  }
}
