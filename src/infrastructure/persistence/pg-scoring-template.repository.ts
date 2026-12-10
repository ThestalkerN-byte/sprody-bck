import { Injectable } from '@nestjs/common';
import { type UUID } from 'crypto';
import { scoringRulesFromRows } from '../../domain/prediction/scoring.js';
import {
  ScoringTemplateRepository,
  type ScoringTemplateListing,
  type VisibleTemplatesCriteria,
} from '../../domain/scoring-template/scoring-template.repository.js';
import { toScoringTemplate } from '../../domain/scoring-template/scoringTemplate.model.js';
import { ConnectionManager } from '../database/connectionManager.js';

/**
 * Una sola consulta literal. $1 deporte (null = todos), $2 usuario que mira, $3 ver todas
 * (SADMIN). Sin $3 solo salen las del sistema (organizador_id NULL) y las de $2: nunca las
 * personalizadas de otro organizador. Una fila por regla (LEFT JOIN): se agrupa en TS.
 */
const LIST_VISIBLE_SQL = `
  SELECT p.id, p.deporte_id, p.organizador_id, p.nombre, p.descripcion, p.activa,
         r.codigo, r.puntos
  FROM plantillas_puntuacion p
  JOIN deportes d ON d.id = p.deporte_id
  LEFT JOIN reglas_puntuacion r ON r.plantilla_id = p.id
  WHERE p.activa AND d.activo
    AND ($1::uuid IS NULL OR p.deporte_id = $1)
    AND ($3::boolean OR p.organizador_id IS NULL OR p.organizador_id = $2::uuid)
  ORDER BY lower(d.nombre), d.id, (p.organizador_id IS NOT NULL), lower(p.nombre), p.id, r.codigo`;

interface Row {
  id: UUID;
  deporte_id: UUID;
  organizador_id: UUID | null;
  nombre: string;
  descripcion: string | null;
  activa: boolean;
  codigo: string | null;
  puntos: number | null;
}

@Injectable()
export class PgScoringTemplateRepository extends ScoringTemplateRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async listVisible(criteria: VisibleTemplatesCriteria): Promise<ScoringTemplateListing[]> {
    const result = await this.db.query<Row>(LIST_VISIBLE_SQL, [
      criteria.sportId ?? null,
      criteria.viewerId,
      criteria.all,
    ]);
    // Map conserva el orden de inserción, que es el del ORDER BY.
    const grouped = new Map<UUID, { row: Row; rules: { code: string; points: number }[] }>();
    for (const row of result.rows) {
      const entry = grouped.get(row.id) ?? { row, rules: [] };
      if (row.codigo !== null && row.puntos !== null) {
        entry.rules.push({ code: row.codigo, points: Number(row.puntos) });
      }
      grouped.set(row.id, entry);
    }
    return [...grouped.values()].map(({ row, rules }) => ({
      template: toScoringTemplate(row),
      rules: scoringRulesFromRows(rules),
    }));
  }
}
