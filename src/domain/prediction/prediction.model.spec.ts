import { UUID } from "crypto";
import { toPrediction, toPredictionModel, type PredictionModel } from "./prediction.model.js";

const id = "ffffffff-ffff-4fff-8fff-ffffffffffff" as UUID;
const matchId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd" as UUID;
const userId = "11111111-1111-4111-8111-111111111111" as UUID;
const createdAt = new Date("2026-10-23T12:00:00.000Z");
const updatedAt = new Date("2026-10-23T15:00:00.000Z");

const row: PredictionModel = {
    id,
    partido_id: matchId,
    usuario_id: userId,
    cargado_por_usuario_id: userId,
    marcador_local: 1,
    marcador_visitante: 0,
    puntos_obtenidos: null,
    created_at: createdAt,
    updated_at: updatedAt,
};

describe("PredictionModel", () => {
    it("mapea la fila de pronosticos a la entidad y de vuelta", () => {
        const prediction = toPrediction(row);

        expect(toPredictionModel(prediction, { createdAt, updatedAt })).toEqual(row);
    });
});
