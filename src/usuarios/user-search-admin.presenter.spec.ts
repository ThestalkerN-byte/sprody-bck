import { type UUID } from 'crypto';
import { describe, expect, it } from 'vitest';
import type { UserSearchRow } from '../domain/abstract/users/user-search.js';
import { toUserSearchResponse } from './user-search-admin.presenter.js';

const T = '99999999-9999-4999-8999-999999999999' as UUID;
const base: UserSearchRow = {
  id: '22222222-2222-4222-8222-222222222222' as UUID,
  firstName: 'Ana', lastName: 'Paz', email: 'ana@x.com', roles: ['JUGADOR', 'SUPERVISOR'],
  active: false, supervisedTournamentId: T, exactEmailMatch: false,
};

describe('toUserSearchResponse', () => {
  it('SADMIN (full): todos los campos', () => {
    const body = toUserSearchResponse({ mode: 'full', items: [base], limit: 20, hasMore: true });
    expect(body).toEqual({
      items: [{
        id: base.id, nombre: 'Ana', apellido: 'Paz', email: 'ana@x.com',
        roles: ['JUGADOR', 'SUPERVISOR'], activo: false, supervisaTorneoId: T,
      }],
      limit: 20,
      hayMas: true,
    });
  });

  it('ADMIN (restricted): sin email salvo coincidencia exacta, sin roles, activo ni supervisión', () => {
    const body = toUserSearchResponse({
      mode: 'restricted',
      items: [base, { ...base, exactEmailMatch: true }],
      limit: 10,
      hasMore: false,
    });
    expect(body.items[0]).toEqual({ id: base.id, nombre: 'Ana', apellido: 'Paz', email: null });
    expect(body.items[1]).toEqual({ id: base.id, nombre: 'Ana', apellido: 'Paz', email: 'ana@x.com' });
    expect(Object.keys(body.items[0])).not.toContain('supervisaTorneoId');
    expect(body).not.toHaveProperty('total');
  });
});
