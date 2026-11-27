import { Sport } from '../../domain/sport/sport.js';
import { SportRepository } from '../../domain/sport/sport.repository.js';

/** Deportes activos para los selects (ruta pública). */
export class ListSports {
  constructor(private readonly sports: SportRepository) {}

  execute(): Promise<Sport[]> {
    return this.sports.listActive();
  }
}
