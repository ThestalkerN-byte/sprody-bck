import { describe, expect, it } from 'vitest';
import { TournamentJoinRequest } from '../domain/tournament-join-request/tournamentJoinRequest.js';
import { toAdminJoinRequestPage } from './join-request-admin.presenter.js';
import { toPublicJoinRequest } from './join-request.presenter.js';

const T = '11111111-1111-4111-8111-111111111111' as never;
const U = '22222222-2222-4222-8222-222222222222' as never;
const R = '33333333-3333-4333-8333-333333333333' as never;
const A = '44444444-4444-4444-8444-444444444444' as never;

describe('toAdminJoinRequestPage', () => {
  it('arma data + meta con el solicitante (email solo backoffice) y fechas ISO', () => {
    const pending = new TournamentJoinRequest(R, T, U, 'pendiente', new Date('2026-01-02T03:04:05.000Z'), null, null);
    const page = toAdminJoinRequestPage({
      items: [{ request: pending, requester: { id: U, firstName: 'Ana', lastName: null, email: 'ana@x.com' } }],
      total: 11,
      page: 2,
      limit: 10,
    });
    expect(page).toEqual({
      data: [
        {
          id: R,
          torneoId: T,
          usuarioId: U,
          estado: 'pendiente',
          solicitadaEn: '2026-01-02T03:04:05.000Z',
          resueltaEn: null,
          resueltaPor: null,
          solicitante: { id: U, nombre: 'Ana', apellido: null, email: 'ana@x.com' },
        },
      ],
      meta: { page: 2, limit: 10, total: 11, totalPages: 2 },
    });
  });

  it('resuelta: resueltaEn ISO y resueltaPor como UUID; página vacía con totalPages 0', () => {
    const done = new TournamentJoinRequest(
      R, T, U, 'aceptada', new Date('2026-01-02T00:00:00.000Z'), new Date('2026-01-03T00:00:00.000Z'), A,
    );
    const page = toAdminJoinRequestPage({
      items: [{ request: done, requester: { id: U, firstName: 'Ana', lastName: 'Paz', email: 'a@x.com' } }],
      total: 1,
      page: 1,
      limit: 10,
    });
    expect(page.data[0]).toMatchObject({ resueltaEn: '2026-01-03T00:00:00.000Z', resueltaPor: A });
    expect(toAdminJoinRequestPage({ items: [], total: 0, page: 1, limit: 10 }).meta.totalPages).toBe(0);
  });

  it('el presenter público de solicitudes (aceptar, rechazar, unirse) sigue sin email', () => {
    const r = new TournamentJoinRequest(R, T, U, 'pendiente', new Date(), null, null);
    expect(JSON.stringify(toPublicJoinRequest(r))).not.toContain('@');
  });
});
