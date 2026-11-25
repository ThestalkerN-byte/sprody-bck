import { describe, expect, it } from 'vitest';
import { defaultRound } from './fixture.js';

describe('defaultRound', () => {
  it('primera jornada con partidos pendientes', () => {
    expect(
      defaultRound([
        { number: 1, matches: 2, pending: 0 },
        { number: 2, matches: 2, pending: 1 },
        { number: 3, matches: 0, pending: 0 },
      ]),
    ).toBe(2);
  });

  it('sin pendientes: la última con partidos; sin partidos: la primera; sin rondas: null', () => {
    expect(
      defaultRound([
        { number: 1, matches: 2, pending: 0 },
        { number: 2, matches: 1, pending: 0 },
        { number: 3, matches: 0, pending: 0 },
      ]),
    ).toBe(2);
    expect(defaultRound([{ number: 1, matches: 0, pending: 0 }, { number: 2, matches: 0, pending: 0 }])).toBe(1);
    expect(defaultRound([])).toBeNull();
  });
});
