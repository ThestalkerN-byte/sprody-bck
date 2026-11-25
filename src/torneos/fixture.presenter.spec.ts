import { describe, expect, it } from 'vitest';
import { toMatchday, toPublicMatch } from './fixture.presenter.js';

const A = { id: '44444444-4444-4444-8444-444444444444', name: 'A' } as const;
const B = { id: '55555555-5555-4555-8555-555555555555', name: 'B' } as const;
const base = {
  id: '33333333-3333-4333-8333-333333333333',
  round: 2,
  date: new Date('2026-12-01T20:00:00Z'),
  status: 'pendiente' as const,
  home: A,
  away: B,
  homeScore: null,
  awayScore: null,
  predictionsCloseAt: new Date('2026-11-30T00:00:00Z'),
};

describe('fixture.presenter', () => {
  it('campos en español con fechas ISO', () => {
    expect(toPublicMatch(base as never)).toEqual({
      id: base.id,
      jornada: 2,
      fecha: '2026-12-01T20:00:00.000Z',
      estado: 'pendiente',
      local: { id: A.id, nombre: 'A' },
      visitante: { id: B.id, nombre: 'B' },
      marcadorLocal: null,
      marcadorVisitante: null,
      cierrePronosticos: '2026-11-30T00:00:00.000Z',
    });
  });

  it('jornada con meta para el selector', () => {
    const page = toMatchday({
      round: 2,
      rounds: [
        { number: 1, matches: 2, pending: 0 },
        { number: 2, matches: 1, pending: 1 },
      ],
      matches: [{ ...base, predictionsOpen: true } as never],
    });
    expect(page.meta).toEqual({
      jornada: 2,
      totalJornadas: 2,
      jornadas: [
        { numero: 1, partidos: 2, pendientes: 0 },
        { numero: 2, partidos: 1, pendientes: 1 },
      ],
    });
    expect(page.data[0]).toMatchObject({ pronosticosAbiertos: true, jornada: 2 });
  });
});
