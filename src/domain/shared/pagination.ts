export interface PageRequest {
  page: number;
  limit: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

/** Cantidad de páginas; 0 si no hay resultados. */
export function totalPages(total: number, limit: number): number {
  return total === 0 ? 0 : Math.ceil(total / limit);
}

/** OFFSET SQL para la página pedida (1-based). */
export function offsetOf(request: PageRequest): number {
  return (request.page - 1) * request.limit;
}
