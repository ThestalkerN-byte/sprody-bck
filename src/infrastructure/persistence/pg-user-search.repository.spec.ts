import { type UUID } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { PgUserSearchRepository } from './pg-user-search.repository.js';

const ME = '11111111-1111-4111-8111-111111111111' as UUID;

function repo() {
  const query = vi.fn().mockResolvedValue({
    rows: [{
      id: 'u1', nombre: 'Ana', apellido: null, email: 'ana@x.com', activo: true, roles: null,
      supervisa_torneo_id: null, email_exacto: true,
    }],
  });
  return { query, repo: new PgUserSearchRepository({ query } as never) };
}

describe('PgUserSearchRepository', () => {
  it('modo full: subcadena escapada, prefijo, excluye al usuario y pide el limit', async () => {
    const { query, repo: r } = repo();
    const rows = await r.search({ text: 'a_b', mode: 'full', excludeUserId: ME }, 21);
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual(['a_b', '%a\\_b%', 'a\\_b%', ME, 21]);
    expect(sql).toContain("ESCAPE '\\'");
    expect(sql).toContain('u.id <> $4');
    expect(sql).not.toMatch(/password|debe_cambiar/);
    expect(rows[0]).toMatchObject({ roles: [], exactEmailMatch: true, active: true });
  });

  it('modo restricted: solo activos, email exacto o prefijo de nombre completo; nunca subcadena de email', async () => {
    const { query, repo: r } = repo();
    await r.search({ text: 'Juan Pé', mode: 'restricted', excludeUserId: ME }, 11);
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual(['Juan Pé', 'Juan Pé%', ME, 11]);
    expect(sql).toContain('u.activo');
    expect(sql).toContain('lower(u.email) = lower($1)');
    expect(sql).not.toMatch(/u\.email ILIKE/);
  });
});
