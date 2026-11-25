import { describe, expect, it, vi } from 'vitest';
import { PgStandingRepository } from './pg-standing.repository.js';

const T = '88888888-8888-4888-8888-888888888888';
const U = '22222222-2222-4222-8222-222222222222';

function repo() {
  const db = { query: vi.fn(), withTransaction: vi.fn() };
  return { repo: new PgStandingRepository(db as never), db };
}

const row = {
  posicion: 7, id: U, nombre: 'Ana', apellido: null, puntos: 12,
  aciertos_exactos: 2, aciertos_ganador: 5, pronosticos_evaluados: 9, total: '1',
};

describe('PgStandingRepository.rank', () => {
  it('consulta parametrizada: torneo, patrón escapado, email, LIMIT y OFFSET', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValue({ rows: [row] });
    const page = await r.rank(T as never, { text: '50%_a' }, { page: 3, limit: 20 });
    const [sql, params] = db.query.mock.calls[0];
    expect(params).toEqual([T, '%50\\%\\_a%', null, 20, 40]);
    expect(sql).toContain("ESCAPE '\\'");
    expect(sql).toContain('lower(u.email) = lower($3)');
    expect(page).toEqual({
      items: [
        {
          position: 7,
          user: { id: U, firstName: 'Ana', lastName: null },
          points: 12,
          exactHits: 2,
          winnerHits: 5,
          evaluated: 9,
        },
      ],
      total: 1,
      page: 3,
      limit: 20,
    });
  });

  it('lee el puesto guardado en posiciones: la búsqueda filtra sin recalcular la posición', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValue({ rows: [] });
    await r.rank(T as never, {}, { page: 1, limit: 20 });
    const sql: string = db.query.mock.calls[0][0];
    expect(sql).toContain('FROM posiciones po');
    expect(sql).toContain('po.puesto AS posicion');
    expect(sql).toContain('po.torneo_id = $1');
    expect(sql).toContain('ORDER BY po.puesto');
    expect(sql).not.toContain('RANK()');
  });

  it('nunca selecciona el email', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValue({ rows: [] });
    await r.rank(T as never, {}, { page: 1, limit: 20 });
    const sql: string = db.query.mock.calls[0][0];
    const select = sql.slice(sql.indexOf('SELECT'), sql.indexOf('FROM posiciones po'));
    expect(select).not.toMatch(/email/);
  });

  it('pasa el email exacto como parámetro aparte', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValue({ rows: [] });
    await r.rank(T as never, { text: 'ana@x.com', email: 'ana@x.com' }, { page: 1, limit: 20 });
    expect(db.query.mock.calls[0][1][2]).toBe('ana@x.com');
  });

  it('no agrega pronósticos en la lectura (el costo queda en la carga de resultados)', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValue({ rows: [] });
    await r.rank(T as never, {}, { page: 1, limit: 20 });
    const [sql] = db.query.mock.calls[0];
    expect(sql).not.toContain('pronosticos ');
    expect(sql).not.toContain('torneo_reglas_puntuacion');
  });

  it('página fuera de rango sin búsqueda: total con un count barato de participantes', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ total: '45' }] });
    const page = await r.rank(T as never, {}, { page: 9, limit: 20 });
    const [sql, params] = db.query.mock.calls[1];
    expect(sql).toContain('FROM posiciones po');
    expect(sql).toContain('JOIN torneo_participantes tp');
    expect(sql).not.toContain('pronosticos');
    expect(params).toEqual([T]);
    expect(page.items).toEqual([]);
    expect(page.total).toBe(45);
  });

  it('página fuera de rango con búsqueda: repite el ranking con LIMIT 1 para el total filtrado', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{ ...row, total: '3' }] });
    const page = await r.rank(T as never, { text: 'ana' }, { page: 9, limit: 20 });
    expect(db.query.mock.calls[1][1]).toEqual([T, '%ana%', null, 1, 0]);
    expect(page.total).toBe(3);
  });
});
