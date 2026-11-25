import { describe, expect, it } from 'vitest';
import { scorePrediction, scoringRulesFromRows } from './scoring.js';

const rules = { exact: 3, winner: 1 };

describe('scorePrediction', () => {
  it.each([
    ['exacto', { home: 2, away: 1 }, { home: 2, away: 1 }, { points: 3, exact: true, winner: true }],
    ['solo ganador', { home: 3, away: 0 }, { home: 2, away: 1 }, { points: 1, exact: false, winner: true }],
    ['empate acertado', { home: 0, away: 0 }, { home: 1, away: 1 }, { points: 1, exact: false, winner: true }],
    ['empate exacto', { home: 1, away: 1 }, { home: 1, away: 1 }, { points: 3, exact: true, winner: true }],
    ['falla (gana el otro)', { home: 0, away: 2 }, { home: 2, away: 1 }, { points: 0, exact: false, winner: false }],
    ['falla (empate vs ganador)', { home: 1, away: 1 }, { home: 2, away: 1 }, { points: 0, exact: false, winner: false }],
  ])('%s', (_, prediction, result, expected) => {
    expect(scorePrediction(prediction, result, rules)).toEqual(expected);
  });

  it('no es acumulativo: un exacto no suma también los de ganador', () => {
    expect(scorePrediction({ home: 1, away: 0 }, { home: 1, away: 0 }, { exact: 5, winner: 2 }).points).toBe(5);
  });
});

describe('scoringRulesFromRows', () => {
  it('lee las reglas por código y una regla ausente vale 0', () => {
    expect(scoringRulesFromRows([{ code: 'resultado_exacto', points: 4 }])).toEqual({ exact: 4, winner: 0 });
    expect(
      scoringRulesFromRows([
        { code: 'acierto_ganador', points: 2 },
        { code: 'resultado_exacto', points: 5 },
      ]),
    ).toEqual({ exact: 5, winner: 2 });
    expect(scoringRulesFromRows([])).toEqual({ exact: 0, winner: 0 });
  });
});
