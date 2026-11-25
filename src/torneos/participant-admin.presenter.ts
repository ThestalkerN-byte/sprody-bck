import { type Page } from '../domain/shared/pagination.js';
import { type ParticipantRow } from '../domain/tournament-participant/participant-listing.js';
import { toPaginationMeta, type PaginationMeta } from './tournament-page.presenter.js';

/**
 * Participante visto desde el backoffice. Incluye el email: este presenter es exclusivo de
 * GET /torneos/:torneoId/participantes, que solo pueden llamar SADMIN, el organizador o un
 * supervisor de ese torneo (ListParticipants → assertCanManage). No usarlo en vistas públicas.
 */
export interface AdminParticipant {
  usuario: { id: string; nombre: string; apellido: string | null; email: string };
  fechaAlta: string;
  puntos: number;
  puesto: number | null;
  esOrganizador: boolean;
  esSupervisor: boolean;
}

export function toAdminParticipant(row: ParticipantRow): AdminParticipant {
  return {
    usuario: {
      id: row.user.id,
      nombre: row.user.firstName,
      apellido: row.user.lastName,
      // oxlint-disable-next-line sprody/no-sensitive-in-presenter -- backoffice: solo gestores
      email: row.user.email,
    },
    fechaAlta: row.joinedAt.toISOString(),
    puntos: row.points,
    puesto: row.position,
    esOrganizador: row.isOrganizer,
    esSupervisor: row.isSupervisor,
  };
}

export function toAdminParticipantPage(page: Page<ParticipantRow>): {
  data: AdminParticipant[];
  meta: PaginationMeta;
} {
  return { data: page.items.map(toAdminParticipant), meta: toPaginationMeta(page) };
}
