import { totalPages, type Page } from '../domain/shared/pagination.js';
import {
  type RestrictedTournamentCard,
  type TournamentCard,
  type TournamentListItem,
} from '../domain/tournament/tournament-search.js';
import { type PublicTournament } from './tournament.presenter.js';

export type PublicTournamentCard = PublicTournament & {
  deporteNombre: string;
  cantidadParticipantes: number;
};

/**
 * Torneo privado visto por un no miembro: solo lo necesario para pedir ingreso. Costo y alias
 * solo vienen si quien mira tiene sesión (clave ausente = no se puede ver; null = gratis).
 */
export interface RestrictedPublicTournamentCard {
  id: string;
  nombre: string;
  deporteId: string;
  deporteNombre: string;
  visibilidad: string;
  cantidadParticipantes: number;
  costoInscripcion?: number | null;
  aliasTransferencia?: string | null;
}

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

function toFullCard(card: TournamentCard): PublicTournamentCard {
  return {
    id: card.id,
    organizadorId: card.organizerId,
    deporteId: card.sportId,
    plantillaId: card.templateId,
    nombre: card.name,
    descripcion: card.description,
    cantidadRondas: card.roundCount,
    formato: card.format,
    visibilidad: card.visibility,
    ciudad: card.city,
    complejo: card.venue,
    fechaLimitePronosticos: card.predictionDeadline
      ? card.predictionDeadline.toISOString()
      : null,
    criterioDesempate: card.tieBreakCriterion,
    puestosConPremio: card.prizePlaces,
    estado: card.status,
    costoInscripcion: card.entryFee,
    aliasTransferencia: card.transferAlias,
    deporteNombre: card.sportName,
    cantidadParticipantes: card.participantCount,
  };
}

function toRestrictedCard(
  card: RestrictedTournamentCard,
): RestrictedPublicTournamentCard {
  return {
    id: card.id,
    nombre: card.name,
    deporteId: card.sportId,
    deporteNombre: card.sportName,
    visibilidad: card.visibility,
    cantidadParticipantes: card.participantCount,
    ...(card.payment
      ? {
          costoInscripcion: card.payment.entryFee,
          aliasTransferencia: card.payment.transferAlias,
        }
      : {}),
  };
}

/** La proyección no tiene token de invitación, así que nunca puede salir en la respuesta. */
export function toTournamentPage(page: Page<TournamentListItem>) {
  return {
    data: page.items.map((item) =>
      item.kind === 'full'
        ? toFullCard(item.card)
        : toRestrictedCard(item.card),
    ),
    meta: toPaginationMeta(page),
  };
}
