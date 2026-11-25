import { type UUID } from 'crypto';
import { type Page, type PageRequest } from '../shared/pagination.js';

/**
 * Fila del listado de participantes del backoffice (proyección de lectura).
 * Incluye el email: solo se usa en un endpoint exclusivo para quien gestiona el torneo.
 */
export interface ParticipantRow {
  user: { id: UUID; firstName: string; lastName: string | null; email: string };
  joinedAt: Date;
  /** Puntos guardados en `posiciones` (0 si todavía no tiene fila). */
  points: number;
  /** Puesto guardado en `posiciones`, o null si todavía no tiene. */
  position: number | null;
  isOrganizer: boolean;
  isSupervisor: boolean;
}

export interface ParticipantSearchCriteria {
  /** Texto literal: se busca como subcadena en nombre, apellido, "nombre apellido" y email. */
  text?: string;
}

/** Listado paginado de los participantes de un torneo, del alta más reciente a la más vieja. */
export abstract class ParticipantListingRepository {
  abstract list(
    tournamentId: UUID,
    criteria: ParticipantSearchCriteria,
    page: PageRequest,
  ): Promise<Page<ParticipantRow>>;
}
