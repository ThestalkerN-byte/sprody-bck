import {
  Controller,
  Get,
  HttpCode,
  NotImplementedException,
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
import { GenerateInvitationLink } from '../application/tournaments/generate-invitation-link.js';
import { ResolveInvitationLink } from '../application/tournaments/resolve-invitation-link.js';
import { JoinTournament } from '../application/tournaments/join-tournament.js';
import { ListJoinRequests } from '../application/tournaments/list-join-requests.js';
import { ResolveJoinRequest } from '../application/tournaments/resolve-join-request.js';
import { type AuthRequest, requireAuth } from '../auth/auth-request.js';
import { Roles } from '../auth/roles.decorator.js';
import { type JoinRequestStatus } from '../domain/tournament-join-request/iTournamentJoinRequest.js';
import { toInvitationCreated, toInvitationTarget } from './invitation.presenter.js';
import { toPublicJoinRequest } from './join-request.presenter.js';

const NO_IMPLEMENTADO = 'Todavía no implementado';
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
  ) {}

  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Crear torneo' })
  crear(): never {
    throw new NotImplementedException(NO_IMPLEMENTADO);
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
  @ApiOperation({ summary: 'Gestionar torneo' })
  gestionar(@Param('torneoId', ParseUUIDPipe) _torneoId: string): never {
    throw new NotImplementedException(NO_IMPLEMENTADO);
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
