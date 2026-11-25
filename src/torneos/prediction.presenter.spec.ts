import { describe, expect, it } from 'vitest';
import { toMatchResult, toMyPredictions, toPublicPrediction } from './prediction.presenter.js';

const view = {
  id: '77777777-7777-4777-8777-777777777777',
  matchId: '33333333-3333-4333-8333-333333333333',
  home: 2,
  away: 1,
  points: 3,
  loadedBySupervisor: true,
  updatedAt: new Date('2026-11-25T12:00:00Z'),
  created: false,
};
const match = {
  id: view.matchId, round: 1, date: null, status: 'jugado' as const,
  home: { id: 'a', name: 'A' }, away: { id: 'b', name: 'B' }, homeScore: 2, awayScore: 1,
  predictionsCloseAt: null,
};

describe('prediction.presenter', () => {
  it('pronóstico en español, sin quién lo cargó ni datos personales', () => {
    const out = toPublicPrediction(view as never);
    expect(out).toEqual({
      id: view.id,
      partidoId: view.matchId,
      marcadorLocal: 2,
      marcadorVisitante: 1,
      puntosObtenidos: 3,
      cargadoPorSupervisor: true,
      actualizadoEn: '2026-11-25T12:00:00.000Z',
      creado: false,
    });
    expect(JSON.stringify(out)).not.toMatch(/email|usuario|cargado_por/i);
  });

  it('mis pronósticos y resultado', () => {
    expect(toMyPredictions([{ match: match as never, prediction: null, closed: true }]).items[0]).toMatchObject({
      pronostico: null,
      cerrado: true,
      partido: { id: match.id, marcadorLocal: 2 },
    });
    expect(
      toMatchResult({ match: match as never, evaluatedPredictions: 4, updatedStandings: 3, correction: true }),
    ).toMatchObject({ pronosticosEvaluados: 4, posicionesActualizadas: 3, correccion: true });
  });
});
