import { UUID } from "crypto";
import { toRound, toRoundModel, type RoundModel } from "./round.model.js";

const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc" as UUID;
const tournamentId = "88888888-8888-4888-8888-888888888888" as UUID;
const createdAt = new Date("2026-10-23T12:00:00.000Z");

const row: RoundModel = {
    id,
    torneo_id: tournamentId,
    numero: 1,
    created_at: createdAt,
};

describe("RoundModel", () => {
    it("mapea la fila de rondas a la entidad y de vuelta", () => {
        const round = toRound(row);

        expect(toRoundModel(round, createdAt)).toEqual(row);
    });
});
