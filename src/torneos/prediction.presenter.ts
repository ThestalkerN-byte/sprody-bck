import { type MyPredictionItem } from '../application/tournaments/list-my-predictions.js';
import { type RecordedResult } from '../application/tournaments/record-match-result.js';
import { type PredictionView } from '../domain/prediction/prediction.repository.js';
import { toPublicMatch, type PublicMatch } from './fixture.presenter.js';

export interface PublicPrediction {
  id: string;
  partidoId: string;
  marcadorLocal: number;
  marcadorVisitante: number;
  puntosObtenidos: number | null;
  cargadoPorSupervisor: boolean;
  actualizadoEn: string;
  creado: boolean;
}

/** No expone quién lo cargó (solo si fue un supervisor) ni datos personales. */
export function toPublicPrediction(view: PredictionView): PublicPrediction {
  return {
    id: view.id,
    partidoId: view.matchId,
    marcadorLocal: view.home,
    marcadorVisitante: view.away,
    puntosObtenidos: view.points,
    cargadoPorSupervisor: view.loadedBySupervisor,
    actualizadoEn: view.updatedAt.toISOString(),
    creado: view.created,
  };
}

export function toMyPredictions(items: MyPredictionItem[]): {
  items: { partido: PublicMatch; pronostico: PublicPrediction | null; cerrado: boolean }[];
} {
  return {
    items: items.map((item) => ({
      partido: toPublicMatch(item.match),
      pronostico: item.prediction ? toPublicPrediction(item.prediction) : null,
      cerrado: item.closed,
    })),
  };
}

export function toMatchResult(result: RecordedResult) {
  return {
    partido: toPublicMatch(result.match),
    pronosticosEvaluados: result.evaluatedPredictions,
    posicionesActualizadas: result.updatedStandings,
    correccion: result.correction,
  };
}
