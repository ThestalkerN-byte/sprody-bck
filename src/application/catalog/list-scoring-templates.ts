import { type UUID } from 'crypto';
import {
  ScoringTemplateRepository,
  type ScoringTemplateListing,
} from '../../domain/scoring-template/scoring-template.repository.js';
import { type TournamentActor } from '../tournaments/tournament-access.js';

/**
 * Plantillas para el select del torneo. Un ADMIN ve las del sistema y las suyas, nunca las
 * personalizadas de otro organizador (d25); un SADMIN ve todas (d24). El rol ya lo exige la ruta.
 */
export class ListScoringTemplates {
  constructor(private readonly templates: ScoringTemplateRepository) {}

  execute(actor: TournamentActor, filter: { sportId?: UUID }): Promise<ScoringTemplateListing[]> {
    return this.templates.listVisible({
      sportId: filter.sportId,
      viewerId: actor.userId,
      all: actor.roles.includes('SADMIN'),
    });
  }
}
