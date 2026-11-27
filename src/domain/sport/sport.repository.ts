import { Sport } from './sport.js';

export abstract class SportRepository {
  /** Deportes activos ordenados por nombre (sin distinguir mayúsculas) e id. */
  abstract listActive(): Promise<Sport[]>;
}
