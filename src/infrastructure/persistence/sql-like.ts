/** Patrón `%texto%` con `\`, `%` y `_` escapados para que se busquen literalmente (usar con ESCAPE '\'). */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
