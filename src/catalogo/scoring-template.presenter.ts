import { type ScoringTemplateListing } from '../domain/scoring-template/scoring-template.repository.js';

export interface PublicScoringTemplate {
  id: string;
  deporteId: string;
  nombre: string;
  descripcion: string | null;
  tipo: 'sistema' | 'personalizada';
  /** Id del dueño (ya público en los torneos); sin nombre ni email del organizador. */
  organizadorId: string | null;
  reglas: { resultadoExacto: number; aciertoGanador: number };
}

/** Sin `activa` ni timestamps: el listado solo trae activas. */
export function toPublicScoringTemplate({ template, rules }: ScoringTemplateListing): PublicScoringTemplate {
  return {
    id: template.id,
    deporteId: template.sportId,
    nombre: template.name,
    descripcion: template.description,
    tipo: template.isSystem ? 'sistema' : 'personalizada',
    organizadorId: template.ownerId,
    reglas: { resultadoExacto: rules.exact, aciertoGanador: rules.winner },
  };
}
