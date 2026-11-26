/** Escapa `\`, `%` y `_` para que se busquen literalmente en un LIKE/ILIKE (usar con ESCAPE '\'). */
function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Patrón `%texto%` (contiene) con comodines escapados. */
export function containsPattern(text: string): string {
  return `%${escapeLike(text)}%`;
}

/** Patrón `texto%` (empieza con) con comodines escapados. */
export function prefixPattern(text: string): string {
  return `${escapeLike(text)}%`;
}
