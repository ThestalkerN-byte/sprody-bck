import { describe, expect, it } from 'vitest';
import { toStandingPage } from './standing.presenter.js';

describe('toStandingPage', () => {
  it('mapea a campos en español, calcula totalPages y no expone email', () => {
    const page = toStandingPage({
      items: [
        {
          position: 3,
          user: { id: '11111111-1111-4111-8111-111111111111', firstName: 'Ana', lastName: 'Pérez' },
          points: 5,
          exactHits: 1,
          winnerHits: 2,
          evaluated: 4,
          receivesPrize: false,
        },
      ],
      total: 41,
      page: 1,
      limit: 20,
    });
    expect(page.meta).toEqual({ page: 1, limit: 20, total: 41, totalPages: 3 });
    expect(page.data[0]).toEqual({
      posicion: 3,
      usuario: { id: '11111111-1111-4111-8111-111111111111', nombre: 'Ana', apellido: 'Pérez' },
      puntos: 5,
      aciertosExactos: 1,
      aciertosGanador: 2,
      pronosticosEvaluados: 4,
      recibePremio: false,
    });
    expect(JSON.stringify(page)).not.toMatch(/email/);
  });
});
