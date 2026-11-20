import { type UUID } from 'crypto';
import {
  type TieBreakCriterion,
  type TournamentFormat,
  type TournamentVisibility,
} from '../../domain/tournament/iTournament.js';
import { type FieldError } from '../auth/errors.js';

export const FORMATS: readonly TournamentFormat[] = ['liga', 'eliminacion', 'grupos'];
export const VISIBILITIES: readonly TournamentVisibility[] = ['publico', 'privado'];
export const TIE_BREAKS: readonly TieBreakCriterion[] = ['puntos_aciertos_fecha'];
export const MAX_ROUNDS = 100;

export interface TournamentFields {
  name: string;
  sportId: UUID;
  templateId: UUID | null;
  roundCount: number;
  format: TournamentFormat;
  visibility: TournamentVisibility;
  city: string | null;
  venue: string | null;
  predictionDeadline: Date | null;
  tieBreakCriterion: TieBreakCriterion;
  prizePlaces: number;
  description: string | null;
}

/** Errores de los campos presentes (`undefined` = no enviado); la fecha límite debe ser futura. */
export function fieldErrors(fields: Partial<TournamentFields>, now: Date): FieldError[] {
  const errors: FieldError[] = [];
  const add = (field: string, message: string) => errors.push({ field, message });

  if (fields.name !== undefined) {
    const name = fields.name.trim();
    if (!name) add('nombre', 'Es obligatorio');
    else if (name.length > 150) add('nombre', 'Supera el máximo de 150 caracteres');
  }
  if (fields.roundCount !== undefined) {
    const n = fields.roundCount;
    if (!Number.isInteger(n) || n < 1 || n > MAX_ROUNDS) {
      add('cantidadRondas', `Debe ser un entero entre 1 y ${MAX_ROUNDS}`);
    }
  }
  if (fields.format !== undefined && !FORMATS.includes(fields.format)) {
    add('formato', 'No es válido');
  }
  if (fields.visibility !== undefined && !VISIBILITIES.includes(fields.visibility)) {
    add('visibilidad', 'No es válida');
  }
  if (fields.city && fields.city.length > 120) add('ciudad', 'Supera el máximo de 120 caracteres');
  if (fields.venue && fields.venue.length > 150) {
    add('complejo', 'Supera el máximo de 150 caracteres');
  }
  if (fields.description && fields.description.length > 500) {
    add('descripcion', 'Supera el máximo de 500 caracteres');
  }
  if (fields.predictionDeadline) {
    const time = fields.predictionDeadline.getTime();
    if (Number.isNaN(time)) add('fechaLimitePronosticos', 'No es válida');
    else if (time <= now.getTime()) add('fechaLimitePronosticos', 'Debe ser una fecha futura');
  }
  if (fields.tieBreakCriterion !== undefined && !TIE_BREAKS.includes(fields.tieBreakCriterion)) {
    add('criterioDesempate', 'No es válido');
  }
  if (fields.prizePlaces !== undefined) {
    if (!Number.isInteger(fields.prizePlaces) || fields.prizePlaces < 0) {
      add('puestosConPremio', 'Debe ser un entero mayor o igual a 0');
    }
  }
  return errors;
}
