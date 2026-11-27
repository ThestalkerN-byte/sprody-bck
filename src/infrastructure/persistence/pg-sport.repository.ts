import { Injectable } from '@nestjs/common';
import { Sport } from '../../domain/sport/sport.js';
import { SportRepository } from '../../domain/sport/sport.repository.js';
import { toSport, type SportModel } from '../../domain/sport/sport.model.js';
import { ConnectionManager } from '../database/connectionManager.js';

const LIST_ACTIVE_SQL = `
  SELECT id, nombre, tipo_marcador, activo
  FROM deportes
  WHERE activo
  ORDER BY lower(nombre), id`;

@Injectable()
export class PgSportRepository extends SportRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async listActive(): Promise<Sport[]> {
    const result = await this.db.query<Omit<SportModel, 'created_at' | 'updated_at'>>(
      LIST_ACTIVE_SQL,
    );
    return result.rows.map(toSport);
  }
}
