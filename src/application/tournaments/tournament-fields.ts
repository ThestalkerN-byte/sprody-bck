import { type UUID } from 'crypto';
import {
  type TieBreakCriterion,
  type TournamentFormat,
  type TournamentVisibility,
} from '../../domain/tournament/iTournament.js';
import {
  ENTRY_FEE_RANGE_MESSAGE,
  TRANSFER_ALIAS_FORMAT_MESSAGE,
  isValidEntryFee,
  isValidTransferAlias,
} from '../../domain/tournament/entry-fee.js';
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
  /** Costo de inscripción en pesos enteros; null = gratis. */
  entryFee: number | null;
  /** Alias o CBU/CVU para transferir; va siempre junto con `entryFee`. */
  transferAlias: string | null;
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
  if (typeof fields.entryFee === 'number' && !isValidEntryFee(fields.entryFee)) {
    add('costoInscripcion', ENTRY_FEE_RANGE_MESSAGE);
  }
  if (typeof fields.transferAlias === 'string' && !isValidTransferAlias(fields.transferAlias)) {
    add('aliasTransferencia', TRANSFER_ALIAS_FORMAT_MESSAGE);
  }
  return errors;
}

export const PRIVATE_ONLY_MESSAGE = 'Solo para torneos privados';
export const TRANSFER_ALIAS_REQUIRED_MESSAGE = 'Es obligatorio si la inscripción tiene costo';
export const ENTRY_FEE_REQUIRED_MESSAGE = 'Es obligatorio si se indica un alias de transferencia';

/** Estado de la inscripción de un torneo (el actual o el que quedaría). */
export type EntryFeeState = Pick<TournamentFields, 'visibility' | 'entryFee' | 'transferAlias'>;
/** Lo que llegó en el pedido; `undefined` = no enviado. */
export type EntryFeeSent = Partial<Pick<TournamentFields, 'entryFee' | 'transferAlias'>>;

/**
 * Estado final de costo y alias: lo actual (en el alta, gratis) más lo enviado.
 * - d4: `entryFee: null` sin alias enviado vacía también el alias.
 * - d6: si el torneo queda público, costo y alias quedan en null (un valor enviado da 400 en
 *   `entryFeeErrors`, así que esto solo vacía lo que ya tenía).
 */
export function finalEntryFee(
  current: Pick<EntryFeeState, 'entryFee' | 'transferAlias'>,
  sent: EntryFeeSent,
  visibility: EntryFeeState['visibility'],
): EntryFeeState {
  if (visibility === 'publico') return { visibility, entryFee: null, transferAlias: null };
  const entryFee = sent.entryFee !== undefined ? sent.entryFee : current.entryFee;
  let transferAlias = sent.transferAlias !== undefined ? sent.transferAlias : current.transferAlias;
  if (sent.entryFee === null && sent.transferAlias === undefined) transferAlias = null;
  return { visibility, entryFee, transferAlias };
}

/**
 * Reglas del estado combinado (d3, d5): solo un privado tiene costo, y costo y alias van juntos.
 * `final` sale de `finalEntryFee`; en un público, el error va en cada campo enviado con valor.
 */
export function entryFeeErrors(final: EntryFeeState, sent: EntryFeeSent): FieldError[] {
  const errors: FieldError[] = [];
  if (final.visibility === 'publico') {
    if (sent.entryFee !== undefined && sent.entryFee !== null) {
      errors.push({ field: 'costoInscripcion', message: PRIVATE_ONLY_MESSAGE });
    }
    if (sent.transferAlias !== undefined && sent.transferAlias !== null) {
      errors.push({ field: 'aliasTransferencia', message: PRIVATE_ONLY_MESSAGE });
    }
    return errors;
  }
  if (final.entryFee !== null && final.transferAlias === null) {
    errors.push({ field: 'aliasTransferencia', message: TRANSFER_ALIAS_REQUIRED_MESSAGE });
  }
  if (final.entryFee === null && final.transferAlias !== null) {
    errors.push({ field: 'costoInscripcion', message: ENTRY_FEE_REQUIRED_MESSAGE });
  }
  return errors;
}
