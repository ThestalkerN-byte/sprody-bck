import { describe, expect, it } from 'vitest';
import { toAdminParticipantPage } from './participant-admin.presenter.js';
import { toPublicStanding } from './standing.presenter.js';

describe('toAdminParticipantPage', () => {
  it('arma data + meta con el email (solo backoffice) y fechas ISO', () => {
    const page = toAdminParticipantPage({
      items: [
        {
          user: { id: 'u1' as never, firstName: 'Ana', lastName: null, email: 'ana@x.com' },
          joinedAt: new Date('2026-01-02T03:04:05.000Z'),
          points: 7,
          position: null,
          isOrganizer: false,
          isSupervisor: true,
        },
      ],
      total: 21,
      page: 2,
      limit: 20,
    });
    expect(page).toEqual({
      data: [
        {
          usuario: { id: 'u1', nombre: 'Ana', apellido: null, email: 'ana@x.com' },
          fechaAlta: '2026-01-02T03:04:05.000Z',
          puntos: 7,
          puesto: null,
          esOrganizador: false,
          esSupervisor: true,
        },
      ],
      meta: { page: 2, limit: 20, total: 21, totalPages: 2 },
    });
  });

  it('el presenter público del ranking sigue sin email', () => {
    const out = toPublicStanding({
      position: 1,
      user: { id: 'u1' as never, firstName: 'Ana', lastName: null },
      points: 1,
      exactHits: 0,
      winnerHits: 1,
      evaluated: 1,
      receivesPrize: false,
    });
    expect(JSON.stringify(out)).not.toContain('email');
  });
});
