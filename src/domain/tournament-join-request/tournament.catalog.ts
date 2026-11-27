import { UUID } from 'crypto';
import { type TemplateUsabilityFacts } from '../scoring-template/template-usability.js';

/** Consulta de deportes y plantillas de puntuación para validar un torneo. */
export abstract class TournamentCatalog {
  abstract isSportAvailable(id: UUID): Promise<boolean>;
  /**
   * Datos de la plantilla para `templateUsableFor`, o null si no existe. Devuelve también las
   * inactivas y las ajenas: la decisión (y que el error no las distinga) es del dominio.
   */
  abstract findTemplate(id: UUID): Promise<TemplateUsabilityFacts | null>;
}
