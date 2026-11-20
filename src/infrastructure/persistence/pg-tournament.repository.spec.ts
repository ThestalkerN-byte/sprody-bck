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
};

describe('containsPattern', () => {
  it('escapa comodines y backslash', () => {
    expect(containsPattern('50%_x')).toBe('%50\\%\\_x%');
    expect(containsPattern('a\\b')).toBe('%a\\\\b%');
  });
});

describe('PgTournamentRepository.search', () => {
  it('envía filtros parametrizados, escapa el texto y pagina', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValueOnce({ rows: [{ total: '13' }] }).mockResolvedValueOnce({ rows: [row] });

    const page = await r.search(
      { text: '50%', sportId: S as never, visibility: 'privado', memberUserId: U as never },
      { page: 2, limit: 12 },
    );

    const [countSql, countParams] = db.query.mock.calls[0];
    expect(countSql).toContain('count(*)');
    expect(countParams).toEqual([S, 'privado', '%50\\%%', U]);
    const [sql, params] = db.query.mock.calls[1];
    expect(sql).toContain("ESCAPE '\\'");
    expect(sql).toContain('ORDER BY t.created_at DESC, t.id DESC');
    expect(sql).toContain('LIMIT $5 OFFSET $6');
    expect(sql).not.toMatch(/t\.token_invitacion/);
    expect(params).toEqual([S, 'privado', '%50\\%%', U, 12, 12]);
    expect(page.total).toBe(13);
    expect(page.items[0].sportName).toBe('Fútbol');
    expect(page.items[0].participantCount).toBe(7);
    expect(page.items[0].tournament.invitationToken).toBeNull();
    expect(page.items[0].tournament.description).toBe('Verano');
  });

  it('sin filtros manda null y con total 0 no consulta la página', async () => {
    const { repo: r, db } = repo();
    db.query.mockResolvedValueOnce({ rows: [{ total: '0' }] });

    const page = await r.search({}, { page: 1, limit: 12 });

    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.query.mock.calls[0][1]).toEqual([null, null, null, null]);
    expect(page).toEqual({ items: [], total: 0, page: 1, limit: 12 });
  });
});
