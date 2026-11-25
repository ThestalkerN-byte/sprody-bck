import { type Page } from '../domain/shared/pagination.js';
import { type JoinRequestRow } from '../domain/tournament-join-request/join-request-listing.js';
import { toPaginationMeta, type PaginationMeta } from './tournament-page.presenter.js';

/**
 * Solicitud de ingreso vista desde el backoffice. Incluye el email del solicitante: este presenter
 * es exclusivo de GET /torneos/:torneoId/solicitudes, que solo pueden llamar SADMIN, el organizador
 * o un supervisor de ese torneo (ListJoinRequests → assertCanManage). No usarlo en vistas públicas;
 * aceptar, rechazar y unirse siguen usando `toPublicJoinRequest`.
 */
export interface AdminJoinRequest {
  id: string;
  torneoId: string;
  /** Igual a `solicitante.id`; se mantiene por compatibilidad. */
  usuarioId: string;
  estado: string;
  solicitadaEn: string;
  resueltaEn: string | null;
  resueltaPor: string | null;
  solicitante: { id: string; nombre: string; apellido: string | null; email: string };
}

export function toAdminJoinRequest(row: JoinRequestRow): AdminJoinRequest {
  const { request, requester } = row;
  return {
    id: request.id,
    torneoId: request.tournamentId,
    usuarioId: request.userId,
    estado: request.status,
    solicitadaEn: request.requestedAt.toISOString(),
    resueltaEn: request.resolvedAt ? request.resolvedAt.toISOString() : null,
    resueltaPor: request.resolvedBy,
    solicitante: {
      id: requester.id,
      nombre: requester.firstName,
      apellido: requester.lastName,
      // oxlint-disable-next-line sprody/no-sensitive-in-presenter -- backoffice: solo gestores
      email: requester.email,
    },
  };
}

export function toAdminJoinRequestPage(page: Page<JoinRequestRow>): {
  data: AdminJoinRequest[];
  meta: PaginationMeta;
} {
  return { data: page.items.map(toAdminJoinRequest), meta: toPaginationMeta(page) };
}
