import type { UUID } from 'crypto';
import { type MarkerType } from './iSport.js';
import { Sport } from './sport.js';

export interface SportChanges {
  name?: string;
  markerType?: MarkerType;
  active?: boolean;
}

export abstract class SportRepository {
  /** Deportes activos ordenados por nombre (sin distinguir mayúsculas) e id. */
  abstract listActive(): Promise<Sport[]>;

  /** Todos los deportes (activos e inactivos), mismo orden que `listActive`. */
  abstract listAll(): Promise<Sport[]>;

  abstract findById(id: UUID): Promise<Sport | null>;

  /** Lanza `SportNameTakenError` si el nombre ya existe (sin distinguir mayúsculas). */
  abstract create(data: { name: string; markerType: MarkerType }): Promise<Sport>;

  /** Null si no existe. Lanza `SportNameTakenError` si el nombre ya existe. */
  abstract update(id: UUID, changes: SportChanges): Promise<Sport | null>;

  /** Si algún torneo usa el deporte. */
  abstract isUsedByTournaments(id: UUID): Promise<boolean>;
}
