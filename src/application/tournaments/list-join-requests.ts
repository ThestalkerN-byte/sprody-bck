import { type UUID } from 'crypto';
import { type Page } from '../../domain/shared/pagination.js';
import { type JoinRequestStatus } from '../../domain/tournament-join-request/iTournamentJoinRequest.js';
import {
  JoinRequestListingRepository,
  type JoinRequestRow,
} from '../../domain/tournament-join-request/join-request-listing.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentNotFoundError } from './errors.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

export interface ListJoinRequestsQuery {
  page: number;
  limit: number;
  /** Sin valor devuelve todas las solicitudes, de cualquier estado. */
  status?: JoinRequestStatus;
  /** Nombre, apellido o email del solicitante (subcadena). */
  search?: string;
}

/**
 * Solicitudes de ingreso de un torneo (backoffice), paginadas y en orden FIFO. Solo SADMIN,
 * organizador o supervisor de ese torneo: el resultado incluye el email de cada solicitante.
 */
export class ListJoinRequests {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly listing: JoinRequestListingRepository,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    query: ListJoinRequestsQuery,
  ): Promise<Page<JoinRequestRow>> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    const text = query.search?.trim();
    return this.listing.list(
      tournament.id,
      { status: query.status, text: text ? text : undefined },
      { page: query.page, limit: query.limit },
    );
  }
}
