/**
 * Regla de puntuación de un pronóstico: ÚNICA fuente de verdad. La carga de resultados la usa
 * para escribir `pronosticos.puntos_obtenidos`, y la tabla de posiciones suma esos puntos.
 * - Resultado exacto: puntos de `resultado_exacto`.
 * - Si no es exacto pero acierta ganador o empate: puntos de `acierto_ganador`.
 * - No es acumulativo. Una regla que el torneo no tiene vale 0.
 */
export interface Score {
  home: number;
  away: number;
}

export interface ScoringRules {
  exact: number;
  winner: number;
}

export interface PredictionScore {
  points: number;
  exact: boolean;
  /** Acertó ganador o empate (incluye los exactos). */
  winner: boolean;
}

export const RULE_EXACT = 'resultado_exacto';
export const RULE_WINNER = 'acierto_ganador';

export function scoringRulesFromRows(rows: { code: string; points: number }[]): ScoringRules {
  const pointsOf = (code: string) => rows.find((r) => r.code === code)?.points ?? 0;
  return { exact: pointsOf(RULE_EXACT), winner: pointsOf(RULE_WINNER) };
}

export function scorePrediction(
  prediction: Score,
  result: Score,
  rules: ScoringRules,
): PredictionScore {
  const exact = prediction.home === result.home && prediction.away === result.away;
  const winner =
    Math.sign(prediction.home - prediction.away) === Math.sign(result.home - result.away);
  const points = exact ? rules.exact : winner ? rules.winner : 0;
  return { points, exact, winner };
}
