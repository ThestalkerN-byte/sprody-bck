import { describe, expect, it, vi } from 'vitest';
import { PgJoinRequestListingRepository } from './pg-join-request-listing.repository.js';

const T = '88888888-8888-4888-8888-888888888888';
const U = '22222222-2222-4222-8222-222222222222';
const R = '33333333-3333-4333-8333-333333333333';

function repo() {
  const db = { query: vi.fn(), withTransaction: vi.fn() };
  return { repo: new PgJoinRequestListingRepository(db as never), db };
}

const row = {
  id: R, torneo_id: T, usuario_id: U, estado: 'pendiente',
  solicitada_en: new Date('2026-01-01T00:00:00.000Z'), resuelta_en: null, resuelta_por: null,
  nombre: 'Ana', apellido: null, email: 'ana@x.com', total: '1',
};

describe('PgJoinRequestListingRepository.list', () => {
  it('consulta parametrizada: torneo, estado, patrón escapado, LIMIT y OFFSET', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValue({ rows: [row] });
    const page = await r.list(T as never, { status: 'pendiente', text: '50%_a' }, { page: 3, limit: 10 });
    const [sql, params] = db.query.mock.calls[0];
    expect(params).toEqual([T, 'pendiente', '%50\\%\\_a%', 10, 20]);
    expect(sql).toContain("ESCAPE '\\'");
    expect(sql).toContain('u.email ILIKE $3');
    expect(sql).toContain('ORDER BY s.solicitada_en ASC, s.id ASC');
    expect(sql).not.toContain('${');
    expect(page.total).toBe(1);
    expect(page.items[0].requester).toEqual({ id: U, firstName: 'Ana', lastName: null, email: 'ana@x.com' });
    expect(page.items[0].request.status).toBe('pendiente');
  });

  it('sin estado ni búsqueda manda null (devuelve todas)', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValue({ rows: [] });
    await r.list(T as never, {}, { page: 1, limit: 10 });
    expect(db.query.mock.calls[0][1]).toEqual([T, null, null, 10, 0]);
    expect(db.query).toHaveBeenCalledTimes(1);
  });

  it('página fuera de rango sin búsqueda: total con un count barato por torneo y estado', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ total: '7' }] });
    const page = await r.list(T as never, { status: 'aceptada' }, { page: 9, limit: 10 });
    expect(db.query.mock.calls[1][0]).toContain('count(*)');
    expect(db.query.mock.calls[1][1]).toEqual([T, 'aceptada']);
    expect(page).toEqual({ items: [], total: 7, page: 9, limit: 10 });
  });

  it('página fuera de rango con búsqueda: repite el listado con LIMIT 1 OFFSET 0 para el total', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [row] });
    const page = await r.list(T as never, { text: 'ana' }, { page: 5, limit: 10 });
    expect(db.query.mock.calls[1][1]).toEqual([T, null, '%ana%', 1, 0]);
    expect(page.total).toBe(1);
    expect(page.items).toEqual([]);
  });
});
