/**
 * Inscripción de un torneo privado (informativa, sin seguimiento de pagos): monto en pesos
 * enteros y alias o CBU/CVU para transferir. `null` en el costo = gratis.
 */
export const ENTRY_FEE_MIN = 1;
export const ENTRY_FEE_MAX = 999_999_999;
export const TRANSFER_ALIAS_MAX_LENGTH = 22;
/**
 * Alias BCRA (6 a 20 letras ASCII, dígitos, punto o guion) o CBU/CVU de exactamente 22 dígitos.
 * Solo formato: no se valida el dígito verificador (d14). La misma regex está en el CHECK
 * `torneos_alias_transferencia_ck` y en el front.
 */
export const TRANSFER_ALIAS_PATTERN = /^(?:[A-Za-z0-9.-]{6,20}|[0-9]{22})$/;

export const ENTRY_FEE_RANGE_MESSAGE = 'Debe ser entre 1 y 999.999.999';
export const TRANSFER_ALIAS_FORMAT_MESSAGE =
  'Debe ser un alias (6 a 20 letras, números, punto o guion) o un CBU/CVU de 22 dígitos';

export function isValidEntryFee(value: number): boolean {
  return Number.isInteger(value) && value >= ENTRY_FEE_MIN && value <= ENTRY_FEE_MAX;
}

export function isValidTransferAlias(value: string): boolean {
  return TRANSFER_ALIAS_PATTERN.test(value);
}
