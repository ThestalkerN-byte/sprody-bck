import { TournamentJoinRequest } from '../domain/tournament-join-request/tournamentJoinRequest.js';

export interface PublicJoinRequest {
  id: string;
  torneoId: string;
  usuarioId: string;
  estado: string;
  solicitadaEn: string;
  resueltaEn: string | null;
  resueltaPor: string | null;
}

export function toPublicJoinRequest(
  request: TournamentJoinRequest,
): PublicJoinRequest {
  return {
    id: request.id,
    torneoId: request.tournamentId,
    usuarioId: request.userId,
    estado: request.status,
    solicitadaEn: request.requestedAt.toISOString(),
    resueltaEn: request.resolvedAt ? request.resolvedAt.toISOString() : null,
    resueltaPor: request.resolvedBy,
  };
}
