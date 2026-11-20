import { totalPages, type Page } from '../domain/shared/pagination.js';
import { type TournamentCard } from '../domain/tournament/tournament-search.js';
import { toPublicTournament, type PublicTournament } from './tournament.presenter.js';

export type PublicTournamentCard = PublicTournament & {
  deporteNombre: string;
  cantidadParticipantes: number;
};

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export function toPaginationMeta(page: Page<unknown>): PaginationMeta {
  return {
    page: page.page,
    limit: page.limit,
    total: page.total,
    totalPages: totalPages(page.total, page.limit),
  };
}

/** No incluye el token de invitación (se apoya en `toPublicTournament`). */
export function toTournamentPage(page: Page<TournamentCard>) {
  return {
    data: page.items.map(
      (card): PublicTournamentCard => ({
        ...toPublicTournament(card.tournament),
        deporteNombre: card.sportName,
        cantidadParticipantes: card.participantCount,
      }),
    ),
    meta: toPaginationMeta(page),
  };
}
