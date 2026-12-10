import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { type TemplateUsabilityFacts } from '../../domain/scoring-template/template-usability.js';
import { TournamentCatalog } from '../../domain/tournament-join-request/tournament.catalog.js';
import { ConnectionManager } from '../database/connectionManager.js';

@Injectable()
export class PgTournamentCatalog extends TournamentCatalog {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async isSportAvailable(id: UUID): Promise<boolean> {
    const result = await this.db.query('SELECT 1 FROM deportes WHERE id = $1 AND activo', [id]);
    return result.rows.length > 0;
  }

  async findTemplate(id: UUID): Promise<TemplateUsabilityFacts | null> {
    const result = await this.db.query<{
      activa: boolean;
      deporte_id: UUID;
      organizador_id: UUID | null;
    }>('SELECT activa, deporte_id, organizador_id FROM plantillas_puntuacion WHERE id = $1', [id]);
    const row = result.rows[0];
    return row ? { active: row.activa, sportId: row.deporte_id, ownerId: row.organizador_id } : null;
  }
}
