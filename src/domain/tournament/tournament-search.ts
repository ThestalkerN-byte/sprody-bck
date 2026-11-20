import { type UUID } from 'crypto';
import { type TournamentVisibility } from './iTournament.js';
import { Tournament } from './tournament.js';

/** Filtros del listado de torneos; los campos ausentes no filtran. */
export interface TournamentSearchCriteria {
  /** Texto a buscar en nombre o descripción (literal, sin comodines). */
  text?: string;
  sportId?: UUID;
  visibility?: TournamentVisibility;
  /** Solo torneos donde este usuario es organizador, supervisor o participante. */
  memberUserId?: UUID;
}

/** Proyección de lectura para la grilla de torneos. */
export interface TournamentCard {
  tournament: Tournament;
  sportName: string;
  participantCount: number;
}
