import { describe, expect, it } from 'vitest';
import { isPredictionOpen, predictionClosesAt } from './prediction-window.js';

const d = (iso: string) => new Date(iso);

describe('predictionClosesAt', () => {
  it('lo primero entre inicio del partido y fecha límite del torneo', () => {
    expect(predictionClosesAt(d('2026-12-01T20:00:00Z'), d('2026-11-30T00:00:00Z'))).toEqual(
      d('2026-11-30T00:00:00Z'),
    );
    expect(predictionClosesAt(d('2026-12-01T20:00:00Z'), d('2026-12-31T00:00:00Z'))).toEqual(
      d('2026-12-01T20:00:00Z'),
    );
  });

  it('ignora las fechas vacías; sin ninguna no hay cierre', () => {
    expect(predictionClosesAt(null, d('2026-12-31T00:00:00Z'))).toEqual(d('2026-12-31T00:00:00Z'));
    expect(predictionClosesAt(d('2026-12-01T20:00:00Z'), null)).toEqual(d('2026-12-01T20:00:00Z'));
    expect(predictionClosesAt(null, null)).toBeNull();
  });
});

describe('isPredictionOpen', () => {
  const match = { status: 'pendiente' as const, date: d('2026-12-01T20:00:00Z') };

  it('abierto antes del cierre y cerrado en el instante exacto del cierre', () => {
    expect(isPredictionOpen(match, null, d('2026-12-01T19:59:59.999Z'))).toBe(true);
    expect(isPredictionOpen(match, null, d('2026-12-01T20:00:00Z'))).toBe(false);
  });

  it('la fecha límite del torneo cierra antes que el partido', () => {
    expect(isPredictionOpen(match, d('2026-11-30T00:00:00Z'), d('2026-11-30T00:00:01Z'))).toBe(false);
  });

  it('sin fechas queda abierto mientras esté pendiente', () => {
    expect(isPredictionOpen({ status: 'pendiente', date: null }, null, d('2030-01-01T00:00:00Z'))).toBe(true);
  });

  it('un partido jugado está cerrado aunque el plazo no haya vencido', () => {
    expect(isPredictionOpen({ status: 'jugado', date: null }, null, d('2020-01-01T00:00:00Z'))).toBe(false);
  });
});
