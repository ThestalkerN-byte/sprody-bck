import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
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
import { type JoinRequestStatus } from '../domain/tournament-join-request/iTournamentJoinRequest.js';
import { toInvitationCreated, toInvitationTarget } from './invitation.presenter.js';
import { toPublicJoinRequest } from './join-request.presenter.js';
import { CreateTournamentDto } from './dto/create-tournament.dto.js';
import { UpdateTournamentDto } from './dto/update-tournament.dto.js';
import { AssignSupervisorDto } from './dto/assign-supervisor.dto.js';
import { toAssignedSupervisor, toPublicSupervisor } from './supervisor.presenter.js';
import { toPublicTournament } from './tournament.presenter.js';

/** Fecha ISO -> Date; `null` y `undefined` se conservan. */
function toDate(value: string | null | undefined): Date | null | undefined {
  return typeof value === 'string' ? new Date(value) : value;
}
const ESTADOS = {
  pendiente: 'pendiente',
  aceptada: 'aceptada',
  rechazada: 'rechazada',
} as const;

@ApiTags('torneos')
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
  ) {}

  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Crear torneo' })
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
      },
    );
    return toPublicTournament(tournament);
  }

  // Ruta literal: va antes de cualquier ':torneoId' de un solo segmento.
  @Get('invitacion/:token')
  @ApiOperation({
    summary: 'Resuelve un link de invitación: indica a qué torneo ir (no suma al usuario)',
  })
  async resolverInvitacion(@Param('token') token: string) {
    return toInvitationTarget(await this.resolveInvitation.execute(token));
  }

  @Post(':torneoId/invitacion')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Genera (o reemplaza) el link de invitación de un torneo privado' })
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
  @ApiOperation({ summary: 'Editar parcialmente un torneo (organizador o SADMIN)' })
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
        roundCount: dto.cantidadRondas,
        format: dto.formato,
        visibility: dto.visibilidad,
        city: dto.ciudad,
        venue: dto.complejo,
        predictionDeadline: toDate(dto.fechaLimitePronosticos),
        tieBreakCriterion: dto.criterioDesempate,
        prizePlaces: dto.puestosConPremio,
      },
    );
    return toPublicTournament(tournament);
  }

  @Post(':torneoId/unirse')
  @Roles('JUGADOR')
  @ApiOperation({
    summary: 'Unirse a un torneo: público entra directo, privado crea una solicitud pendiente',
  })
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
    return { resultado: 'solicitud_pendiente', solicitud: toPublicJoinRequest(result.request) };
  }

  @Get(':torneoId/solicitudes')
  @Roles('ADMIN', 'SUPERVISOR')
  @ApiOperation({ summary: 'Lista las solicitudes de ingreso del torneo' })
  async solicitudes(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Query('estado', new ParseEnumPipe(ESTADOS, { optional: true }))
    estado: JoinRequestStatus | undefined,
    @Req() request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const requests = await this.listJoinRequests.execute(
      { userId: auth.user.id, roles: auth.roles },
      torneoId as typeof auth.user.id,
      estado,
    );
    return requests.map(toPublicJoinRequest);
  }

  @Post(':torneoId/supervisores')
  @Roles('ADMIN')
  @ApiOperation({
    summary: 'Asigna un supervisor al torneo (le otorga el rol SUPERVISOR si falta); organizador o SADMIN',
  })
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
  @ApiOperation({ summary: 'Quita un supervisor del torneo (conserva su rol); organizador o SADMIN' })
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

  @Get(':torneoId/supervisores')
  @Roles('ADMIN', 'SUPERVISOR')
  @ApiOperation({ summary: 'Lista los supervisores del torneo' })
  async supervisores(
    @Param('torneoId', ParseUUIDPipe) torneoId: string,
    @Req() request: AuthRequest,
  ) {
    const auth = requireAuth(request);
    const supervisors = await this.listSupervisors.execute(
      { userId: auth.user.id, roles: auth.roles },
      torneoId as typeof auth.user.id,
    );
    return supervisors.map(toPublicSupervisor);
  }

  @Post('solicitudes/:solicitudId/aceptar')
  @HttpCode(200)
  @Roles('ADMIN', 'SUPERVISOR')
  @ApiOperation({ summary: 'Acepta una solicitud de ingreso y suma al jugador al torneo' })
  aceptar(
    @Param('solicitudId', ParseUUIDPipe) solicitudId: string,
    @Req() request: AuthRequest,
  ) {
    return this.resolver(solicitudId, 'aceptada', request);
  }

  @Post('solicitudes/:solicitudId/rechazar')
  @HttpCode(200)
  @Roles('ADMIN', 'SUPERVISOR')
  @ApiOperation({ summary: 'Rechaza una solicitud de ingreso' })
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
