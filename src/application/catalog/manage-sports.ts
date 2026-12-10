import type { UUID } from 'crypto';
import { type MarkerType } from '../../domain/sport/iSport.js';
import { Sport } from '../../domain/sport/sport.js';
import { SportChanges, SportRepository } from '../../domain/sport/sport.repository.js';
import { SportMarkerLockedError, SportNotFoundError } from './errors.js';

/** Todos los deportes, incluidos los dados de baja (ADMIN y SADMIN). */
export class ListAllSports {
  constructor(private readonly sports: SportRepository) {}

  execute(): Promise<Sport[]> {
    return this.sports.listAll();
  }
}

export class CreateSport {
  constructor(private readonly sports: SportRepository) {}

  execute(data: { name: string; markerType: MarkerType }): Promise<Sport> {
    return this.sports.create(data);
  }
}

/**
 * Edición parcial. El tipo de marcador queda fijo si algún torneo usa el deporte
 * (los resultados ya cargados dependen de él). `active: true` reactiva una baja.
 */
export class UpdateSport {
  constructor(private readonly sports: SportRepository) {}

  async execute(id: UUID, changes: SportChanges): Promise<Sport> {
    const current = await this.sports.findById(id);
    if (!current) throw new SportNotFoundError();
    if (
      changes.markerType !== undefined &&
      changes.markerType !== current.markerType &&
      (await this.sports.isUsedByTournaments(id))
    ) {
      throw new SportMarkerLockedError();
    }
    const updated = await this.sports.update(id, changes);
    if (!updated) throw new SportNotFoundError();
    return updated;
  }
}

/**
 * Baja lógica (activo = false): deja de aparecer en GET /deportes y no se puede elegir en
 * torneos nuevos; los torneos existentes lo conservan. Idempotente.
 */
export class DeactivateSport {
  constructor(private readonly sports: SportRepository) {}

  async execute(id: UUID): Promise<void> {
    const updated = await this.sports.update(id, { active: false });
    if (!updated) throw new SportNotFoundError();
  }
}
