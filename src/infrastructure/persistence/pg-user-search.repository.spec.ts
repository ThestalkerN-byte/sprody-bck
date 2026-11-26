import { type UUID } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { PgUserSearchRepository } from './pg-user-search.repository.js';

const ME = '11111111-1111-4111-8111-111111111111' as UUID;

function repo(rows: unknown[]) {
  const query = vi.fn().mockResolvedValue({ rows });
  return { query, repo: new PgUserSearchRepository({ query } as never) };
}

describe('PgUserSearchRepository', () => {
  it('modo full: subcadena escapada, prefijo, excluye al usuario y pide el limit', async () => {
    const { query, repo: r } = repo([{
      id: 'u1', nombre: 'Ana', apellido: null, email: 'ana@x.com', activo: true, roles: null,
      supervisa_torneo_id: null,
    }]);
    const rows = await r.searchFull({ text: 'a_b', excludeUserId: ME }, 21);
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual(['a_b', '%a\\_b%', 'a\\_b%', ME, 21]);
    expect(sql).toContain("ESCAPE '\\'");
    expect(sql).toContain('u.id <> $4');
    expect(sql).not.toMatch(/password|debe_cambiar/);
    expect(rows[0]).toEqual({
      id: 'u1', firstName: 'Ana', lastName: null, email: 'ana@x.com', roles: [], active: true,
      supervisedTournamentId: null,
    });
  });

  it('modo restricted: solo activos, email exacto o prefijo; no lee email (salvo exacto), roles ni supervisión', async () => {
    const { query, repo: r } = repo([{ id: 'u1', nombre: 'Juan', apellido: 'Pérez', email_exacto: null }]);
    const rows = await r.searchRestricted({ text: 'Juan Pé', excludeUserId: ME }, 11);
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual(['Juan Pé', 'Juan Pé%', ME, 11]);
    expect(sql).toContain('u.activo');
    expect(sql).toContain('lower(u.email) = lower($1)');
    expect(sql).not.toMatch(/u\.email ILIKE/);
    expect(sql).toContain('CASE WHEN lower(u.email) = lower($1) THEN u.email END');
    expect(sql).not.toMatch(/usuario_roles|torneo_supervisores|u\.activo AS|SELECT u\.id, u\.nombre, u\.apellido, u\.email\b/);
    expect(rows).toEqual([{ id: 'u1', firstName: 'Juan', lastName: 'Pérez', email: null }]);
  });
});
