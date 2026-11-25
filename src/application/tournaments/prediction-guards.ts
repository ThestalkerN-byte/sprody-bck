import { type UUID } from 'crypto';
import { isPredictionOpen } from '../../domain/prediction/prediction-window.js';
import {
  type PredictionGuard,
  type PredictionMatchSnapshot,
} from '../../domain/prediction/prediction.repository.js';
import { MatchNotFoundError, PredictionClosedError, type MatchIssue } from './errors.js';

/**
 * Guardia de escritura de pronósticos (todo o nada), evaluada por el repositorio dentro de la
 * transacción con el torneo bloqueado y la hora de la base:
 * - algún partido que no es del torneo -> 404 con el detalle (un partido ajeno = inexistente);
 * - algún partido cerrado (jugado o pasado el cierre) -> 409 con el detalle.
 */
export function predictionWindowGuard(matchIds: UUID[], withDetails: boolean): PredictionGuard {
  return (snapshots: ReadonlyMap<UUID, PredictionMatchSnapshot>) => {
    const missing: MatchIssue[] = matchIds
      .filter((id) => !snapshots.has(id))
      .map((id) => ({ partidoId: id, motivo: 'no_existe' }));
    if (missing.length > 0) throw new MatchNotFoundError(withDetails ? missing : undefined);
    const closed: MatchIssue[] = matchIds
      .filter((id) => {
        const s = snapshots.get(id);
        return !s || !isPredictionOpen(s, s.tournamentDeadline, s.now);
      })
      .map((id) => ({ partidoId: id, motivo: 'cerrado' }));
    if (closed.length > 0) throw new PredictionClosedError(withDetails ? closed : undefined);
  };
}
