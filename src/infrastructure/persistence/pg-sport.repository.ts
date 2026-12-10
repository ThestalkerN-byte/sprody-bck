import { Injectable } from '@nestjs/common';
import type { UUID } from 'crypto';
import { SportNameTakenError } from '../../application/catalog/errors.js';
import { type MarkerType } from '../../domain/sport/iSport.js';
import { Sport } from '../../domain/sport/sport.js';
import { SportChanges, SportRepository } from '../../domain/sport/sport.repository.js';
import { toSport, type SportModel } from '../../domain/sport/sport.model.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { isUniqueViolation } from './pg-errors.js';

type SportRow = Omit<SportModel, 'created_at' | 'updated_at'>;

const LIST_ACTIVE_SQL = `
  SELECT id, nombre, tipo_marcador, activo
  FROM deportes
  WHERE activo
  ORDER BY lower(nombre), id`;

const LIST_ALL_SQL = `
  SELECT id, nombre, tipo_marcador, activo
  FROM deportes
  ORDER BY lower(nombre), id`;

const FIND_SQL = `SELECT id, nombre, tipo_marcador, activo FROM deportes WHERE id = $1`;

const INSERT_SQL = `
  INSERT INTO deportes (nombre, tipo_marcador)
  VALUES ($1, $2)
  RETURNING id, nombre, tipo_marcador, activo`;

// COALESCE: un campo ausente (NULL) conserva el valor actual.
const UPDATE_SQL = `
  UPDATE deportes
  SET nombre = COALESCE($2, nombre),
      tipo_marcador = COALESCE($3, tipo_marcador),
      activo = COALESCE($4, activo),
      updated_at = now()
  WHERE id = $1
  RETURNING id, nombre, tipo_marcador, activo`;

const USED_SQL = `SELECT EXISTS (SELECT 1 FROM torneos WHERE deporte_id = $1) AS used`;

@Injectable()
export class PgSportRepository extends SportRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async listActive(): Promise<Sport[]> {
    const result = await this.db.query<SportRow>(LIST_ACTIVE_SQL);
    return result.rows.map(toSport);
  }

  async listAll(): Promise<Sport[]> {
    const result = await this.db.query<SportRow>(LIST_ALL_SQL);
    return result.rows.map(toSport);
  }

  async findById(id: UUID): Promise<Sport | null> {
    const result = await this.db.query<SportRow>(FIND_SQL, [id]);
    return result.rows[0] ? toSport(result.rows[0]) : null;
  }

  async create(data: { name: string; markerType: MarkerType }): Promise<Sport> {
    try {
      const result = await this.db.query<SportRow>(INSERT_SQL, [data.name, data.markerType]);
      return toSport(result.rows[0]);
    } catch (error) {
      if (isUniqueViolation(error)) throw new SportNameTakenError();
      throw error;
    }
  }

  async update(id: UUID, changes: SportChanges): Promise<Sport | null> {
    try {
      const result = await this.db.query<SportRow>(UPDATE_SQL, [
        id,
        changes.name ?? null,
        changes.markerType ?? null,
        changes.active ?? null,
      ]);
      return result.rows[0] ? toSport(result.rows[0]) : null;
    } catch (error) {
      if (isUniqueViolation(error)) throw new SportNameTakenError();
      throw error;
    }
  }

  async isUsedByTournaments(id: UUID): Promise<boolean> {
    const result = await this.db.query<{ used: boolean }>(USED_SQL, [id]);
    return result.rows[0]?.used === true;
  }
}
