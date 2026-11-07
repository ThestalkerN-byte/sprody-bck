import { UUID } from 'crypto';
import { type JoinRequestStatus } from './iTournamentJoinRequest.js';
import { TournamentJoinRequest } from './tournamentJoinRequest.js';

export abstract class JoinRequestRepository {
  abstract insert(request: TournamentJoinRequest): Promise<TournamentJoinRequest>;
  abstract findById(id: UUID): Promise<TournamentJoinRequest | null>;
  abstract findPending(
    tournamentId: UUID,
    userId: UUID,
  ): Promise<TournamentJoinRequest | null>;
  abstract listByTournament(
    tournamentId: UUID,
    status?: JoinRequestStatus,
  ): Promise<TournamentJoinRequest[]>;
  /**
   * Resuelve una solicitud pendiente. Si se acepta, crea al participante en la
   * misma transaccion. Devuelve null si la solicitud ya no estaba pendiente.
   */
  abstract resolve(
    requestId: UUID,
    status: 'aceptada' | 'rechazada',
    resolverId: UUID,
    now: Date,
  ): Promise<TournamentJoinRequest | null>;
}
