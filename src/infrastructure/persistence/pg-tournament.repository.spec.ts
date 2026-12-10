import { describe, expect, it, vi } from 'vitest';
import { containsPattern, PgTournamentRepository } from './pg-tournament.repository.js';

const T = '88888888-8888-4888-8888-888888888888';
const U = '22222222-2222-4222-8222-222222222222';
const S = '55555555-5555-4555-8555-555555555555';
const AT = new Date('2026-11-07T12:00:00.000Z');

function repo() {
  const db = { query: vi.fn(), withTransaction: vi.fn() };
  return { repo: new PgTournamentRepository(db as never), db };
}

const row = {
  id: T, organizador_id: U, deporte_id: S, plantilla_id: null, nombre: 'Copa', cantidad_rondas: 3,
  formato: 'liga', visibilidad: 'privado', ciudad: null, complejo: null, fecha_limite_pronosticos: null,
  criterio_desempate: 'puntos_aciertos_fecha', puestos_con_premio: 0, token_invitacion: null,
  descripcion: 'Verano', created_at: AT, updated_at: AT, deporte_nombre: 'Fútbol', cantidad_participantes: '7',
  es_miembro: false, total: '13', plantilla_personalizada: true,
  costo_inscripcion: 5000, alias_transferencia: 'torneo.sprody.mp',
};

describe('containsPattern', () => {
  it('escapa comodines y backslash', () => {
    expect(containsPattern('50%_x')).toBe('%50\\%\\_x%');
    expect(containsPattern('a\\b')).toBe('%a\\\\b%');
  });
});

describe('PgTournamentRepository.search', () => {
  it('una sola consulta parametrizada: escapa el texto, pagina y trae el total con count(*) OVER()', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValueOnce({ rows: [row] });

    const page = await r.search(
      { text: '50%', sportId: S as never, visibility: 'privado', memberUserId: U as never, viewerUserId: U as never, city: 'Bs_As' },
      { page: 2, limit: 12 },
    );

    expect(db.query).toHaveBeenCalledTimes(1);
    const [sql, params] = db.query.mock.calls[0];
    expect(sql).toContain('count(*) OVER()');
    expect(sql).toContain("ESCAPE '\\'");
    expect(sql).toContain('ORDER BY t.created_at DESC, t.id DESC');
    expect(sql).toContain('LIMIT $6 OFFSET $7');
    expect(sql).not.toMatch(/token_invitacion/);
    expect(params).toEqual([S, 'privado', '%50\\%%', U, U, 12, 12, '%Bs\\_As%']);
    expect(page.total).toBe(13);
    expect(page.items[0]).toMatchObject({
      id: T,
      sportName: 'Fútbol',
      participantCount: 7,
      description: 'Verano',
      viewerIsMember: false,
      templateIsCustom: true,
      entryFee: 5000,
      transferAlias: 'torneo.sprody.mp',
    });
    expect(sql).toContain('t.costo_inscripcion, t.alias_transferencia');
    expect(sql).toMatch(/pp\.organizador_id IS NOT NULL\) AS plantilla_personalizada/);
    expect(page.items[0]).not.toHaveProperty('invitationToken');
  });

  it('sin filtros manda null y con 0 resultados en la página 1 no repite la consulta', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValueOnce({ rows: [] });

    const page = await r.search({}, { page: 1, limit: 12 });

    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.query.mock.calls[0][1]).toEqual([null, null, null, null, null, 12, 0, null]);
    expect(page).toEqual({ items: [], total: 0, page: 1, limit: 12 });
  });

  it('página fuera de rango: pide la primera fila solo para conocer el total', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [row] });

    const page = await r.search({}, { page: 5, limit: 12 });

    expect(db.query.mock.calls[1][1]).toEqual([null, null, null, null, null, 1, 0, null]);
    expect(page).toEqual({ items: [], total: 13, page: 5, limit: 12 });
  });
});

describe('PgTournamentRepository.findById / findByInvitationToken', () => {
  it('usan consultas literales distintas con el valor como parámetro', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValue({ rows: [] });

    await r.findById(T as never);
    await r.findByInvitationToken('tok');

    expect(db.query.mock.calls[0][0]).toContain('WHERE id = $1');
    expect(db.query.mock.calls[0][1]).toEqual([T]);
    expect(db.query.mock.calls[1][0]).toContain('WHERE token_invitacion = $1');
    expect(db.query.mock.calls[1][1]).toEqual(['tok']);
  });
});
