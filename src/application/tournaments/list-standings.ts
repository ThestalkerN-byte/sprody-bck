import { type UUID } from 'crypto';
import { type Page } from '../../domain/shared/pagination.js';
import { StandingRepository } from '../../domain/standing/standing.repository.js';
import { type StandingRow } from '../../domain/standing/standing-ranking.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { type Tournament } from '../../domain/tournament/tournament.js';
import { NotAllowedToViewStandingsError, TournamentNotFoundError } from './errors.js';
import { canManage, type TournamentActor } from './tournament-access.js';

export interface ListStandingsQuery {
  page: number;
  limit: number;
  /** Texto de búsqueda: nombre o apellido; para gestores también email exacto. */
  search?: string;
}

export interface StandingItem extends StandingRow {
  receivesPrize: boolean;
}

/**
 * Tabla de posiciones de un torneo.
 * - Público: la ve cualquiera, incluso sin sesión.
 * - Privado: SADMIN, organizador, supervisores y participantes; el resto recibe 403.
 * - La búsqueda por email (igualdad exacta) solo aplica para quien gestiona el torneo,
 *   para no permitir enumerar emails registrados.
 */
export class ListStandings {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly participants: TournamentParticipantRepository,
    private readonly standings: StandingRepository,
  ) {}

  async execute(
    actor: TournamentActor | null,
    tournamentId: UUID,
    query: ListStandingsQuery,
  ): Promise<Page<StandingItem>> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();

    const manager = actor
      ? await canManage(actor, tournament, this.supervisors)
      : false;
    if (!(await this.canView(actor, tournament, manager))) {
      throw new NotAllowedToViewStandingsError();
    }

    const text = query.search?.trim();
    const page = await this.standings.rank(
      tournament.id,
      {
        text: text ? text : undefined,
        email: manager && text ? text : undefined,
      },
      { page: query.page, limit: query.limit },
    );
    return {
      ...page,
      items: page.items.map((row) => ({
        ...row,
        receivesPrize: row.position <= tournament.prizePlaces,
      })),
    };
  }

  private async canView(
    actor: TournamentActor | null,
    tournament: Tournament,
    manager: boolean,
  ): Promise<boolean> {
    if (tournament.visibility === 'publico') return true;
    if (!actor) return false;
    if (manager) return true;
    return this.participants.exists(tournament.id, actor.userId);
  }
}
