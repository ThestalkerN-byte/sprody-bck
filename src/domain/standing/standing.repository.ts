import { type UUID } from 'crypto';
import { type Page, type PageRequest } from '../shared/pagination.js';
import { type StandingRow, type StandingSearchCriteria } from './standing-ranking.js';

/**
 * Ranking de un torneo. La posición se calcula sobre todos los participantes y el filtro de
 * búsqueda se aplica después, así un usuario buscado conserva su puesto real.
 * v1: cálculo en vivo desde pronósticos (ver PENDIENTES.md sobre la tabla `posiciones`).
 */
export abstract class StandingRepository {
  abstract rank(
    tournamentId: UUID,
    criteria: StandingSearchCriteria,
    page: PageRequest,
  ): Promise<Page<StandingRow>>;
}
