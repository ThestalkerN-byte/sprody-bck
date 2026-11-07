import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { TournamentCatalog } from '../../domain/tournament-join-request/tournament.catalog.js';
import { ConnectionManager } from '../database/connectionManager.js';

@Injectable()
export class PgTournamentCatalog extends TournamentCatalog {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async isSportAvailable(id: UUID): Promise<boolean> {
    return this.exists('SELECT 1 FROM deportes WHERE id = $1 AND activo', id);
  }

  async isTemplateAvailable(id: UUID): Promise<boolean> {
    return this.exists('SELECT 1 FROM plantillas_puntuacion WHERE id = $1 AND activa', id);
  }

  private async exists(sql: string, id: UUID): Promise<boolean> {
    const result = await this.db.query(sql, [id]);
    return result.rows.length > 0;
  }
}
