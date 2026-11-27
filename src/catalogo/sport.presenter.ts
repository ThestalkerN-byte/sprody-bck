import { Sport } from '../domain/sport/sport.js';

export interface PublicSport {
  id: string;
  nombre: string;
  tipoMarcador: string;
}

/** Sin `activo` ni timestamps: el listado solo trae activos. */
export function toPublicSport(sport: Sport): PublicSport {
  return { id: sport.id, nombre: sport.name, tipoMarcador: sport.markerType };
}
