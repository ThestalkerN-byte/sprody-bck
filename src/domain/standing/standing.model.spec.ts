import { UUID } from "crypto";
import { toStanding, toStandingModel, type StandingModel } from "./standing.model.js";

const id = "12121212-1212-4121-8121-121212121212" as UUID;
const tournamentId = "88888888-8888-4888-8888-888888888888" as UUID;
const userId = "11111111-1111-4111-8111-111111111111" as UUID;
const updatedAt = new Date("2026-10-23T15:00:00.000Z");

const row: StandingModel = {
    id,
    torneo_id: tournamentId,
    usuario_id: userId,
    puntos: 3,
    aciertos: 1,
    puesto: 1,
    recibe_premio: true,
    updated_at: updatedAt,
};

describe("StandingModel", () => {
    it("mapea la fila de posiciones a la entidad y de vuelta", () => {
        const standing = toStanding(row);

        expect(toStandingModel(standing, updatedAt)).toEqual(row);
    });
});
