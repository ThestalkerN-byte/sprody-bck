import { UUID } from 'crypto';
import { type ScoringRules } from '../prediction/scoring.js';
import { ScoringTemplate } from './scoringTemplate.js';

/** Plantilla con sus reglas, para el listado (una regla ausente vale 0). */
export interface ScoringTemplateListing {
  template: ScoringTemplate;
  rules: ScoringRules;
}

export interface VisibleTemplatesCriteria {
  /** Filtra por deporte; ausente = todos los deportes. */
  sportId?: UUID;
  /** Usuario que mira: ve las del sistema y las suyas. */
  viewerId: UUID;
  /** true (SADMIN) = también las personalizadas de cualquier organizador. */
  all: boolean;
}

export abstract class ScoringTemplateRepository {
  /**
   * Plantillas activas de deportes activos visibles para `viewerId` (sistema + propias, o todas
   * con `all`). Orden: deporte (por nombre), las del sistema primero, después por nombre e id.
   */
  abstract listVisible(criteria: VisibleTemplatesCriteria): Promise<ScoringTemplateListing[]>;
}
