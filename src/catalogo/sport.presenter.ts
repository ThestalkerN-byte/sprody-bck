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

export interface AdminSport extends PublicSport {
  activo: boolean;
}

/** Para el ABM (SADMIN): incluye `activo`. */
export function toAdminSport(sport: Sport): AdminSport {
  return { ...toPublicSport(sport), activo: sport.active };
}
