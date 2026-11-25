/** Helpers compartidos por los DTOs de query paginados. */

/** Página máxima: acota el OFFSET de las consultas paginadas. */
export const MAX_PAGE = 200;

/** Recorta; un texto vacío o solo espacios se ignora (undefined) para no filtrar. */
export function blankToUndefined({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/**
 * Booleano estricto desde query string: solo "true" o "false".
 * Lee el valor original (`obj[key]`) para que una conversión implícita no convierta "false" en true.
 */
export function strictBoolean({
  obj,
  key,
}: {
  obj: Record<string, unknown>;
  key: string;
}): unknown {
  const raw = obj[key];
  if (raw === 'true' || raw === true) return true;
  if (raw === 'false' || raw === false) return false;
  return raw;
}
