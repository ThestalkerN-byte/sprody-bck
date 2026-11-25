import { type UUID } from 'crypto';
import { type Page, type PageRequest } from '../shared/pagination.js';
import { type JoinRequestStatus } from './iTournamentJoinRequest.js';
import { type TournamentJoinRequest } from './tournamentJoinRequest.js';

/**
 * Fila del listado de solicitudes del backoffice (proyección de lectura).
 * Incluye el email del solicitante: solo se usa en un endpoint exclusivo para quien gestiona el torneo.
 */
export interface JoinRequestRow {
  request: TournamentJoinRequest;
  requester: { id: UUID; firstName: string; lastName: string | null; email: string };
}

export interface JoinRequestSearchCriteria {
  /** Sin valor devuelve todas las solicitudes, de cualquier estado. */
  status?: JoinRequestStatus;
  /** Texto literal: se busca como subcadena en nombre, apellido, "nombre apellido" y email. */
  text?: string;
}

/** Listado paginado de las solicitudes de un torneo, de la más vieja a la más nueva (FIFO). */
export abstract class JoinRequestListingRepository {
  abstract list(
    tournamentId: UUID,
    criteria: JoinRequestSearchCriteria,
    page: PageRequest,
  ): Promise<Page<JoinRequestRow>>;
}
