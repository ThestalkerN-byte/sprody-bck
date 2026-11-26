import { type UUID } from 'crypto';
import { describe, expect, it } from 'vitest';
import type { FullUserSearchRow, RestrictedUserSearchRow } from '../domain/abstract/users/user-search.js';
import { toUserSearchResponse } from './user-search-admin.presenter.js';

const T = '99999999-9999-4999-8999-999999999999' as UUID;
const U = '22222222-2222-4222-8222-222222222222' as UUID;
const full: FullUserSearchRow = {
  id: U, firstName: 'Ana', lastName: 'Paz', email: 'ana@x.com', roles: ['JUGADOR', 'SUPERVISOR'],
  active: false, supervisedTournamentId: T,
};

describe('toUserSearchResponse', () => {
  it('SADMIN (full): todos los campos', () => {
    const body = toUserSearchResponse({ mode: 'full', items: [full], limit: 20, hasMore: true });
    expect(body).toEqual({
      items: [{
        id: U, nombre: 'Ana', apellido: 'Paz', email: 'ana@x.com',
        roles: ['JUGADOR', 'SUPERVISOR'], activo: false, supervisaTorneoId: T,
      }],
      limit: 20,
      hayMas: true,
    });
  });

  it('ADMIN (restricted): solo id, nombre, apellido y el email que vino de la base', () => {
    const rows: RestrictedUserSearchRow[] = [
      { id: U, firstName: 'Ana', lastName: 'Paz', email: null },
      { id: U, firstName: 'Ana', lastName: 'Paz', email: 'ana@x.com' },
    ];
    const body = toUserSearchResponse({ mode: 'restricted', items: rows, limit: 10, hasMore: false });
    expect(body.items[0]).toEqual({ id: U, nombre: 'Ana', apellido: 'Paz', email: null });
    expect(body.items[1]).toEqual({ id: U, nombre: 'Ana', apellido: 'Paz', email: 'ana@x.com' });
    expect(Object.keys(body.items[0])).not.toContain('supervisaTorneoId');
    expect(body).not.toHaveProperty('total');
  });
});
