import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { UUID } from 'crypto';
import { ListTournaments } from '../application/tournaments/list-tournaments.js';
import { ListStandings } from '../application/tournaments/list-standings.js';
import { ListStandingsQueryDto } from './dto/list-standings.query.dto.js';
import { StandingPageResponseDto } from './dto/standing.response.dto.js';
import { toStandingPage } from './standing.presenter.js';
import { CreateTournament } from '../application/tournaments/create-tournament.js';
import { UpdateTournament } from '../application/tournaments/update-tournament.js';
import { GenerateInvitationLink } from '../application/tournaments/generate-invitation-link.js';
import { ResolveInvitationLink } from '../application/tournaments/resolve-invitation-link.js';
import { JoinTournament } from '../application/tournaments/join-tournament.js';
import { ListJoinRequests } from '../application/tournaments/list-join-requests.js';
import { AssignSupervisor } from '../application/tournaments/assign-supervisor.js';
import { RemoveSupervisor } from '../application/tournaments/remove-supervisor.js';
import { ListSupervisors } from '../application/tournaments/list-supervisors.js';
import { ResolveJoinRequest } from '../application/tournaments/resolve-join-request.js';
import { type AuthRequest, requireAuth } from '../auth/auth-request.js';
import { Roles } from '../auth/roles.decorator.js';
import { OptionalAuth } from '../auth/optional-auth.decorator.js';
import { ListTournamentsQueryDto } from './dto/list-tournaments.query.dto.js';
import { TournamentPageResponseDto } from './dto/tournament-page.response.dto.js';
import { toTournamentPage } from './tournament-page.presenter.js';
import {
  toInvitationCreated,
  toInvitationTarget,
} from './invitation.presenter.js';
import { toPublicJoinRequest } from './join-request.presenter.js';
import { toAdminJoinRequestPage } from './join-request-admin.presenter.js';
import { ListJoinRequestsQueryDto } from './dto/list-join-requests.query.dto.js';
import { CreateTournamentDto } from './dto/create-tournament.dto.js';
import { UpdateTournamentDto } from './dto/update-tournament.dto.js';
import { AssignSupervisorDto } from './dto/assign-supervisor.dto.js';
import {
  toAssignedSupervisor,
  toPublicSupervisor,
} from './supervisor-admin.presenter.js';
import { toPublicTournament } from './tournament.presenter.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { TournamentResponseDto } from './dto/tournament.response.dto.js';
import {
  JoinedResponseDto,
  JoinRequestPendingResponseDto,
  JoinRequestResponseDto,
  AdminJoinRequestPageResponseDto,
} from './dto/join-request.response.dto.js';
import {
  AssignedSupervisorResponseDto,
  SupervisorResponseDto,
} from './dto/supervisor.response.dto.js';
import {
  InvitationCreatedResponseDto,
  InvitationTargetResponseDto,
} from './dto/invitation.response.dto.js';

/** Fecha ISO -> Date; `null` y `undefined` se conservan. */
function toDate(value: string | null | undefined): Date | null | undefined {
  return typeof value === 'string' ? new Date(value) : value;
}

/** Pedidos por minuto por IP para GET /torneos. */
export const LISTADO_POR_MINUTO = 60;

@ApiTags('torneos')
@ApiBearerAuth()
@Controller('torneos')
export class TorneosController {
  constructor(
    private readonly joinTournament: JoinTournament,
    private readonly listJoinRequests: ListJoinRequests,
    private readonly resolveJoinRequest: ResolveJoinRequest,
    private readonly generateInvitation: GenerateInvitationLink,
    private readonly resolveInvitation: ResolveInvitationLink,
    private readonly createTournament: CreateTournament,
    private readonly updateTournament: UpdateTournament,
    private readonly assignSupervisor: AssignSupervisor,
    private readonly removeSupervisor: RemoveSupervisor,
    private readonly listSupervisors: ListSupervisors,
    private readonly listTournaments: ListTournaments,
    private readonly listStandings: ListStandings,
  ) {}

  @Post()
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Crear torneo',
    description:
      'Crea un torneo cuyo organizador es el usuario autenticado. Solo ADMIN o SADMIN. ' +
      'El deporte (y la plantilla, si se envía) deben existir y estar disponibles; la fecha límite de pronósticos debe ser futura. ' +
      'La plantilla tiene que ser del sistema o propia del organizador y del deporte del torneo: inexistente, inactiva o de otro organizador ' +
      'responden 400 en `plantillaId` con el mismo mensaje ("La plantilla no existe o no está disponible"); de otro deporte, 400 ' +
      '"La plantilla no corresponde al deporte del torneo". Los ids salen de GET /deportes y GET /plantillas?deporteId=. ' +
      'Por defecto el criterio de desempate es `puntos_aciertos_fecha` y los puestos con premio son 0. ' +
      '`costoInscripcion` (entero de 1 a 999.999.999; null o ausente = gratis) y `aliasTransferencia` (alias de 6 a 20 letras, números, punto o guion, o CBU/CVU de 22 dígitos; ' +
      'se recortan los extremos) son informativos, solo para torneos privados (400 "Solo para torneos privados") y van juntos ' +
      '(400 en el que falte: "Es obligatorio si la inscripción tiene costo" / "Es obligatorio si se indica un alias de transferencia"). ' +
      'La respuesta no incluye el token de invitación: para un torneo privado se genera aparte.',
  })
  @ApiCreatedResponse({
    type: TournamentResponseDto,
    description: 'Torneo creado',
  })
  @ApiErrors(400, 401)
  async crear(@Body() dto: CreateTournamentDto, @Req() request: AuthRequest) {
    const auth = requireAuth(request);
    const tournament = await this.createTournament.execute(
      { userId: auth.user.id, roles: auth.roles },
      {
        name: dto.nombre,
        sportId: dto.deporteId as typeof auth.user.id,
        templateId: (dto.plantillaId ?? null) as typeof auth.user.id | null,
        roundCount: dto.cantidadRondas,
        format: dto.formato,
        visibility: dto.visibilidad,
        city: dto.ciudad,
        venue: dto.complejo,
        predictionDeadline: toDate(dto.fechaLimitePronosticos),
        tieBreakCriterion: dto.criterioDesempate,
        prizePlaces: dto.puestosConPremio,
        description: dto.descripcion ?? null,
        entryFee: dto.costoInscripcion,
        transferAlias: dto.aliasTransferencia,
      },
    );
    return toPublicTournament(tournament);
  }

  @Get()
  @OptionalAuth()
  // La respuesta depende de quién mira (en GET /torneos, costo y alias solo con sesión): ningún
  // caché la reusa para otra sesión ni para un anónimo.
  @Header('Cache-Control', 'private, no-cache')
  @Header('Vary', 'Origin, Authorization, Cookie')
  // Endpoint anónimo y con consultas pesadas: limita a LISTADO_POR_MINUTO pedidos por IP.
  @Throttle({ default: { limit: LISTADO_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Listar torneos',
    description:
      'Grilla paginada de torneos, ordenada por creación (más nuevo primero). ' +
      'Sin filtros de pertenencia ("Explorar") no requiere sesión y lista torneos públicos y privados ' +
      '(los privados aparecen para poder solicitar ingreso; nunca se expone el token de invitación). ' +
      '`soloMisTorneos=true` requiere sesión (401) y devuelve los torneos donde el usuario es organizador, supervisor o participante. ' +
      '`todos=true` requiere sesión y rol SADMIN (401/403). `soloMisTorneos` y `todos` juntos responden 400. ' +
      'Un privado del que el usuario no es miembro se devuelve reducido (id, nombre, deporte, visibilidad, participantes); con `todos=true` se devuelve completo. ' +
      'Si la plantilla del torneo es personalizada, `plantillaId` sale en null salvo para el organizador del torneo o un SADMIN (no se revela qué plantilla propia usa otro organizador). ' +
      'Costo y alias de inscripción: la tarjeta completa trae `costoInscripcion` y `aliasTransferencia` (null en un público o gratis); ' +
      'la reducida los suma solo si hay sesión (cualquier rol): sin sesión las dos claves no vienen (ausente = no se puede ver; null = gratis). ' +
      'Una `busqueda` vacía se ignora (mínimo 3 caracteres). Un token inválido o vencido, o un usuario que debe cambiar su contraseña, se trata como pedido anónimo. ' +
      'Cache-Control: private, no-cache; Vary: Origin, Authorization, Cookie (la respuesta depende de la sesión). ' +
      `Máximo ${LISTADO_POR_MINUTO} pedidos por minuto por IP (429).`,
  })
  @ApiOkResponse({
    type: TournamentPageResponseDto,
    description: 'Página de torneos',
  })
  @ApiErrors(400, 401, 403, 429)
  async listar(
    @Query() query: ListTournamentsQueryDto,
    @Req() request: AuthRequest,
  ) {
    const auth = request.auth;
    const page = await this.listTournaments.execute(
      auth ? { userId: auth.user.id, roles: auth.roles } : null,
      {
        page: query.page,
        limit: query.limit,
        search: query.busqueda,
        city: query.ciudad,
        sportId: query.deporteId as UUID | undefined,
        visibility: query.tipo,
        onlyMine: query.soloMisTorneos === true,
        all: query.todos === true,
      },
    );
    return toTournamentPage(page);
  }

  // Ruta literal: va antes de cualquier ':torneoId' de un solo segmento.
  @Get('invitacion/:token')
  @ApiOperation({
    summary: 'Resolver link de invitación',
    description:
      'Dado el token de un link de invitación, indica a qué torneo redirigir. Solo redirige: no suma al usuario ' +
      'al torneo ni crea una solicitud; para ingresar hay que llamar luego a "unirse". Requiere sesión.',
  })
  @ApiParam({
    name: 'token',
    description: 'Token opaco del link de invitación',
    example: 'q1w2e3r4t5y6u7i8o9p0',
  })
  @ApiOkResponse({
    type: InvitationTargetResponseDto,
    description: 'Torneo al que apunta la invitación',
  })
  @ApiErrors(401, 404)
  async resolverInvitacion(@Param('token') token: string) {
    return toInvitationTarget(await this.resolveInvitation.execute(token));
  }

  @Post(':torneoId/invitacion')
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Generar link de invitación',
    description:
      'Genera el link de invitación de un torneo privado; si ya había uno, lo reemplaza y el anterior deja de servir. ' +
      'Solo el organizador de ese torneo, o SADMIN (un supervisor no alcanza; si no, 403). ' +
      'Si el torneo es público o está finalizado responde 409.',
  })
  @ApiParam({
    name: 'torneoId',
    format: 'uuid',
    description: 'Identificador del torneo',
  })
  @ApiCreatedResponse({
    type: InvitationCreatedResponseDto,
    description: 'Link de invitación generado',
  })
  @ApiErrors(400, 401, 404, 409)
  async generarInvitacion(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Req() request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const result = await this.generateInvitation.execute(
      { userId: auth.user.id, roles: auth.roles },
      torneoId as typeof auth.user.id,
    );
    return toInvitationCreated(result);
  }

  @Patch(':torneoId')
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Editar torneo',
    description:
      'Edición parcial: solo se modifican los campos enviados (al menos uno; `ciudad`, `complejo` y `fechaLimitePronosticos` aceptan null para vaciarlos). ' +
      'Solo el organizador de ese torneo, o SADMIN (si no, 403). ' +
      'Responde 409 si se cambia el deporte o el formato con participantes, equipos o partidos ya cargados, o la cantidad de rondas con partidos. ' +
      '`plantillaId` cambia la plantilla y re-copia sus reglas, solo sin partidos jugados (409); la misma plantilla es un no-op y null deja el torneo sin plantilla. ' +
      'Vale la plantilla del dueño del torneo aunque edite un SADMIN; las reglas de validación son las del alta (400 en `plantillaId`). ' +
      'Si se cambia el deporte sin `plantillaId` y la plantilla actual es de otro deporte, responde 400 en `plantillaId`. ' +
      'Al cambiar la visibilidad se invalida el link de invitación vigente. ' +
      '`costoInscripcion`/`aliasTransferencia` se validan sobre el estado final (lo actual más lo enviado): van juntos y solo en privados ' +
      '(400 "Solo para torneos privados" en cada campo enviado con valor si el torneo es o queda público). `costoInscripcion: null` pasa a gratis y vacía el alias; ' +
      'pasar a público vacía costo, alias y link. Se pueden cambiar aunque haya participantes o partidos jugados.',
  })
  @ApiParam({
    name: 'torneoId',
    format: 'uuid',
    description: 'Identificador del torneo',
  })
  @ApiOkResponse({
    type: TournamentResponseDto,
    description: 'Torneo actualizado',
  })
  @ApiErrors(400, 401, 404, 409)
  async gestionar(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Body() dto: UpdateTournamentDto,
    @Req() request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const tournament = await this.updateTournament.execute(
      { userId: auth.user.id, roles: auth.roles },
      torneoId as typeof auth.user.id,
      {
        name: dto.nombre,
        sportId: dto.deporteId as typeof auth.user.id | undefined,
        templateId: dto.plantillaId as typeof auth.user.id | null | undefined,
        roundCount: dto.cantidadRondas,
        format: dto.formato,
        visibility: dto.visibilidad,
        city: dto.ciudad,
        venue: dto.complejo,
        predictionDeadline: toDate(dto.fechaLimitePronosticos),
        tieBreakCriterion: dto.criterioDesempate,
        prizePlaces: dto.puestosConPremio,
        description: dto.descripcion,
        entryFee: dto.costoInscripcion,
        transferAlias: dto.aliasTransferencia,
      },
    );
    return toPublicTournament(tournament);
  }

  @Post(':torneoId/unirse')
  @Roles('JUGADOR')
  @ApiOperation({
    summary: 'Unirse a un torneo',
    description:
      'Solo JUGADOR. En un torneo público el usuario ingresa directo (201 `{ resultado: "ingresado" }`). ' +
      'En un torneo privado se crea una solicitud pendiente (202 `{ resultado: "solicitud_pendiente", solicitud }`) ' +
      'que debe resolver el organizador o un supervisor. ' +
      'Responde 409 si el usuario ya participa, ya tiene una solicitud pendiente, fue dado de baja (expulsado) ' +
      'por el organizador o el torneo está finalizado.',
  })
  @ApiParam({
    name: 'torneoId',
    format: 'uuid',
    description: 'Identificador del torneo',
  })
  @ApiCreatedResponse({
    type: JoinedResponseDto,
    description: 'Torneo público: ingreso directo',
  })
  @ApiAcceptedResponse({
    type: JoinRequestPendingResponseDto,
    description: 'Torneo privado: solicitud de ingreso creada y pendiente',
  })
  @ApiErrors(400, 401, 404, 409)
  async unirse(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const auth = requireAuth(request);
    const result = await this.joinTournament.execute({
      userId: auth.user.id,
      tournamentId: torneoId as ReturnType<typeof requireAuth>['user']['id'],
    });

    if (result.outcome === 'joined') {
      return { resultado: 'ingresado' };
    }

    response.status(202);
    return {
      resultado: 'solicitud_pendiente',
      solicitud: toPublicJoinRequest(result.request),
    };
  }

  @Get(':torneoId/solicitudes')
  @Roles('ADMIN', 'SUPERVISOR')
  // Devuelve emails y la búsqueda los incluye por subcadena: se limita aunque sea solo para gestores.
  @Throttle({ default: { limit: LISTADO_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Listar solicitudes de ingreso',
    description:
      'Listado paginado de las solicitudes de ingreso del torneo, de la más vieja a la más nueva (FIFO). ' +
      'Solo el organizador o un supervisor de ese torneo, o SADMIN (si no, 403). ' +
      'El estado se pide con el query `estado` (pendiente, aceptada o rechazada): **no hay filtro por defecto**, ' +
      'sin `estado` devuelve todas. Para la bandeja de pendientes usar `estado=pendiente`. ' +
      '`busqueda` encuentra por parte del nombre, apellido o email del solicitante. ' +
      'Cada solicitud incluye `solicitante` con nombre, apellido y email. ' +
      'Cambio respecto de la versión anterior: la respuesta es `{ data, meta }` y ya no un array. ' +
      `Máximo ${LISTADO_POR_MINUTO} pedidos por minuto por IP (429).`,
  })
  @ApiParam({
    name: 'torneoId',
    format: 'uuid',
    description: 'Identificador del torneo',
  })
  @ApiOkResponse({
    type: AdminJoinRequestPageResponseDto,
    description: 'Página de solicitudes del torneo',
  })
  @ApiErrors(400, 401, 403, 404, 429)
  async solicitudes(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Query() query: ListJoinRequestsQueryDto,
    @Req() request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const page = await this.listJoinRequests.execute(
      { userId: auth.user.id, roles: auth.roles },
      torneoId as typeof auth.user.id,
      {
        page: query.page,
        limit: query.limit,
        status: query.estado,
        search: query.busqueda,
      },
    );
    return toAdminJoinRequestPage(page);
  }

  @Post(':torneoId/supervisores')
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Asignar supervisor',
    description:
      'Asigna un usuario como supervisor del torneo y le otorga el rol SUPERVISOR si todavía no lo tiene. ' +
      'Solo el organizador de ese torneo, o SADMIN (si no, 403). ' +
      'Responde 404 si el usuario no existe y 409 si es el organizador del torneo, ya es supervisor (de este u otro torneo) ' +
      'o el torneo está finalizado.',
  })
  @ApiParam({
    name: 'torneoId',
    format: 'uuid',
    description: 'Identificador del torneo',
  })
  @ApiCreatedResponse({
    type: AssignedSupervisorResponseDto,
    description: 'Supervisor asignado',
  })
  @ApiErrors(400, 401, 404, 409)
  async asignarSupervisor(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Body() dto: AssignSupervisorDto,
    @Req() request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const supervisor = await this.assignSupervisor.execute(
      { userId: auth.user.id, roles: auth.roles },
      torneoId as typeof auth.user.id,
      dto.usuarioId as typeof auth.user.id,
    );
    return toAssignedSupervisor(supervisor, torneoId);
  }

  @Delete(':torneoId/supervisores/:usuarioId')
  @HttpCode(204)
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Quitar supervisor',
    description:
      'Quita al usuario como supervisor del torneo; conserva su rol SUPERVISOR. ' +
      'Solo el organizador de ese torneo, o SADMIN (si no, 403). Responde 404 si el usuario no era supervisor de ese torneo ' +
      'y 409 si el torneo está finalizado.',
  })
  @ApiParam({
    name: 'torneoId',
    format: 'uuid',
    description: 'Identificador del torneo',
  })
  @ApiParam({
    name: 'usuarioId',
    format: 'uuid',
    description: 'Identificador del usuario supervisor a quitar',
  })
  @ApiNoContentResponse({ description: 'Supervisor quitado (sin contenido)' })
  @ApiErrors(400, 401, 404, 409)
  async quitarSupervisor(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @Req() request: AuthRequest,
  ): Promise<void> {
    const auth = requireAuth(request);
    await this.removeSupervisor.execute(
      { userId: auth.user.id, roles: auth.roles },
      torneoId as typeof auth.user.id,
      usuarioId as typeof auth.user.id,
    );
  }

  @Get(':torneoId/posiciones')
  @OptionalAuth()
  // La respuesta depende de quién mira (en GET /torneos, costo y alias solo con sesión): ningún
  // caché la reusa para otra sesión ni para un anónimo.
  @Header('Cache-Control', 'private, no-cache')
  @Header('Vary', 'Origin, Authorization, Cookie')
  // Ruta pública con agregación pesada: mismo límite por IP que el listado.
  @Throttle({ default: { limit: LISTADO_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Tabla de posiciones',
    description:
      'Ranking paginado del torneo. La posición se calcula sobre todos los participantes ' +
      '(puntos, después aciertos exactos, después el primer pronóstico cargado) y los empatados comparten puesto (1, 1, 3). ' +
      '`busqueda` filtra por nombre o apellido sin cambiar la posición real; para el organizador, supervisores o SADMIN ' +
      'también coincide con el email exacto. El email nunca se devuelve. ' +
      'Torneo público: lo ve cualquiera. Privado: SADMIN, organizador, supervisores y participantes (si no, 403). ' +
      `Máximo ${LISTADO_POR_MINUTO} pedidos por minuto por IP (429).`,
  })
  @ApiParam({
    name: 'torneoId',
    format: 'uuid',
    description: 'Identificador del torneo',
  })
  @ApiOkResponse({
    type: StandingPageResponseDto,
    description: 'Página del ranking',
  })
  @ApiErrors(400, 403, 404, 429)
  async posiciones(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Query() query: ListStandingsQueryDto,
    @Req() request: AuthRequest,
  ) {
    const auth = request.auth;
    const page = await this.listStandings.execute(
      auth ? { userId: auth.user.id, roles: auth.roles } : null,
      torneoId as UUID,
      { page: query.page, limit: query.limit, search: query.busqueda },
    );
    return toStandingPage(page);
  }

  @Get(':torneoId/supervisores')
  @Roles('ADMIN', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Listar supervisores',
    description:
      'Lista los supervisores asignados al torneo. ' +
      'Solo el organizador o un supervisor de ese torneo, o SADMIN (si no, 403).',
  })
  @ApiParam({
    name: 'torneoId',
    format: 'uuid',
    description: 'Identificador del torneo',
  })
  @ApiOkResponse({
    type: [SupervisorResponseDto],
    description: 'Supervisores del torneo',
  })
  @ApiErrors(400, 401, 404)
  async supervisores(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Req() request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const supervisors = await this.listSupervisors.execute(
      { userId: auth.user.id, roles: auth.roles },
      torneoId as typeof auth.user.id,
    );
    return supervisors.map((s) => toPublicSupervisor(s));
  }

  @Post('solicitudes/:solicitudId/aceptar')
  @HttpCode(200)
  @Roles('ADMIN', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Aceptar solicitud de ingreso',
    description:
      'Acepta una solicitud pendiente y suma al jugador al torneo. ' +
      'Solo el organizador o un supervisor de ese torneo, o SADMIN (si no, 403). ' +
      'Responde 409 si la solicitud ya fue resuelta, si el jugador fue dado de baja (expulsado) del torneo ' +
      'o si el torneo está finalizado.',
  })
  @ApiParam({
    name: 'solicitudId',
    format: 'uuid',
    description: 'Identificador de la solicitud de ingreso',
  })
  @ApiOkResponse({
    type: JoinRequestResponseDto,
    description: 'Solicitud resuelta como aceptada',
  })
  @ApiErrors(400, 401, 404, 409)
  aceptar(
    @Param('solicitudId', ParseUUIDPipe) solicitudId: string,
    @Req() request: AuthRequest,
  ) {
    return this.resolver(solicitudId, 'aceptada', request);
  }

  @Post('solicitudes/:solicitudId/rechazar')
  @HttpCode(200)
  @Roles('ADMIN', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Rechazar solicitud de ingreso',
    description:
      'Rechaza una solicitud pendiente; el jugador no ingresa al torneo. ' +
      'Solo el organizador o un supervisor de ese torneo, o SADMIN (si no, 403). ' +
      'Responde 409 si la solicitud ya fue resuelta o si el torneo está finalizado.',
  })
  @ApiParam({
    name: 'solicitudId',
    format: 'uuid',
    description: 'Identificador de la solicitud de ingreso',
  })
  @ApiOkResponse({
    type: JoinRequestResponseDto,
    description: 'Solicitud resuelta como rechazada',
  })
  @ApiErrors(400, 401, 404, 409)
  rechazar(
    @Param('solicitudId', ParseUUIDPipe) solicitudId: string,
    @Req() request: AuthRequest,
  ) {
    return this.resolver(solicitudId, 'rechazada', request);
  }

  private async resolver(
    solicitudId: string,
    decision: 'aceptada' | 'rechazada',
    request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const resolved = await this.resolveJoinRequest.execute(
      { userId: auth.user.id, roles: auth.roles },
      solicitudId as typeof auth.user.id,
      decision,
    );
    return toPublicJoinRequest(resolved);
  }
}
