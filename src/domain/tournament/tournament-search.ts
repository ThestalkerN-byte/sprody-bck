import { type UUID } from 'crypto';
import {
  type TieBreakCriterion,
  type TournamentFormat,
  type TournamentStatus,
  type TournamentVisibility,
} from './iTournament.js';

/** Filtros del listado de torneos; los campos ausentes no filtran. */
export interface TournamentSearchCriteria {
  /** Texto a buscar en nombre o descripción (literal, sin comodines). */
  text?: string;
  sportId?: UUID;
  /** Ciudad (contiene, literal). Solo matchea públicos o torneos de los que el que mira es miembro. */
  city?: string;
  visibility?: TournamentVisibility;
  /** Solo torneos donde este usuario es organizador, supervisor o participante. */
  memberUserId?: UUID;
  /** Usuario que mira la grilla: se usa para calcular `viewerIsMember` (no filtra). */
  viewerUserId?: UUID;
}

/**
 * Proyección de lectura para la grilla de torneos. No es la entidad `Tournament` y no tiene
 * token de invitación: no se puede reutilizar por error para escribir (update) un torneo.
 */
export interface TournamentCard {
  id: UUID;
  organizerId: UUID;
  sportId: UUID;
  templateId: UUID | null;
  /**
   * La plantilla es personalizada (de un organizador). Su id solo lo ve el organizador del torneo
   * o un SADMIN: a cualquier otro le diría qué plantilla propia usa ese organizador (d25).
   */
  templateIsCustom: boolean;
  name: string;
  description: string | null;
  roundCount: number;
  format: TournamentFormat;
  visibility: TournamentVisibility;
  city: string | null;
  venue: string | null;
  predictionDeadline: Date | null;
  tieBreakCriterion: TieBreakCriterion;
  prizePlaces: number;
  /** Estado del torneo ('activo' o 'finalizado'). */
  status: TournamentStatus;
  /** Costo de inscripción (pesos enteros); null = gratis. */
  entryFee: number | null;
  /** Alias o CBU/CVU para transferir la inscripción; null si es gratis. */
  transferAlias: string | null;
  sportName: string;
  participantCount: number;
  /** El usuario que mira es organizador, supervisor o participante. */
  viewerIsMember: boolean;
}

/**
 * Datos mínimos de un torneo privado para quien no es miembro (solo para pedir ingreso).
 * `payment` solo viene si el lector tiene sesión (d7/d11): sin `payment` = no lo puede ver.
 */
export type RestrictedTournamentCard = Pick<
  TournamentCard,
  'id' | 'name' | 'sportId' | 'sportName' | 'visibility' | 'participantCount'
> & {
  payment?: Pick<TournamentCard, 'entryFee' | 'transferAlias'>;
};

export type TournamentListItem =
  | { kind: 'full'; card: TournamentCard }
  | { kind: 'restricted'; card: RestrictedTournamentCard };
