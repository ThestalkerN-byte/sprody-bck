import { totalPages, type Page } from '../domain/shared/pagination.js';
import { type StandingItem } from '../application/tournaments/list-standings.js';
import { type PaginationMeta } from './tournament-page.presenter.js';

export interface PublicStanding {
  posicion: number;
  usuario: { id: string; nombre: string; apellido: string | null };
  puntos: number;
  aciertosExactos: number;
  aciertosGanador: number;
  pronosticosEvaluados: number;
  recibePremio: boolean;
}

/** Nunca incluye el email del usuario. */
export function toPublicStanding(item: StandingItem): PublicStanding {
  return {
    posicion: item.position,
    usuario: {
      id: item.user.id,
      nombre: item.user.firstName,
      apellido: item.user.lastName,
    },
    puntos: item.points,
    aciertosExactos: item.exactHits,
    aciertosGanador: item.winnerHits,
    pronosticosEvaluados: item.evaluated,
    recibePremio: item.receivesPrize,
  };
}

export function toStandingPage(page: Page<StandingItem>): {
  data: PublicStanding[];
  meta: PaginationMeta;
} {
  return {
    data: page.items.map(toPublicStanding),
    meta: {
      page: page.page,
      limit: page.limit,
      total: page.total,
      totalPages: totalPages(page.total, page.limit),
    },
  };
}
