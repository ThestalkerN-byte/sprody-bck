import { type UUID } from 'crypto';
import { type Page } from '../../domain/shared/pagination.js';
import {
  ParticipantListingRepository,
  type ParticipantRow,
} from '../../domain/tournament-participant/participant-listing.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentNotFoundError } from './errors.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

export interface ListParticipantsQuery {
  page: number;
  limit: number;
  /** Nombre, apellido o email (subcadena). */
  search?: string;
}

/**
 * Participantes confirmados de un torneo (backoffice). Solo SADMIN, organizador o supervisor de
 * ese torneo: el resultado incluye emails. Los participantes ven el ranking en /posiciones.
 */
export class ListParticipants {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly listing: ParticipantListingRepository,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    query: ListParticipantsQuery,
  ): Promise<Page<ParticipantRow>> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    const text = query.search?.trim();
    return this.listing.list(
      tournament.id,
      { text: text ? text : undefined },
      { page: query.page, limit: query.limit },
    );
  }
}
