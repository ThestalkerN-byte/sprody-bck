import { UUID } from "crypto";
import { Prediction } from "./prediction.js";

export interface PredictionModel {
    id: string;
    partido_id: string;
    usuario_id: string;
    cargado_por_usuario_id: string;
    marcador_local: number;
    marcador_visitante: number;
    puntos_obtenidos: number | null;
    created_at: Date;
    updated_at: Date;
}

export function toPrediction(model: PredictionModel): Prediction {
    return new Prediction(
        model.id as UUID,
        model.partido_id as UUID,
        model.usuario_id as UUID,
        model.cargado_por_usuario_id as UUID,
        model.marcador_local,
        model.marcador_visitante,
        model.puntos_obtenidos,
    );
}

export function toPredictionModel(
    prediction: Prediction,
    timestamps: { createdAt: Date; updatedAt: Date },
): PredictionModel {
    return {
        id: prediction.id,
        partido_id: prediction.matchId,
        usuario_id: prediction.userId,
        cargado_por_usuario_id: prediction.submittedByUserId,
        marcador_local: prediction.homeScore,
        marcador_visitante: prediction.awayScore,
        puntos_obtenidos: prediction.pointsAwarded,
        created_at: timestamps.createdAt,
        updated_at: timestamps.updatedAt,
    };
}
