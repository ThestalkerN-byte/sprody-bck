import { UUID } from "crypto";
import { toSport, toSportModel, type SportModel } from "./sport.model.js";

const id = "55555555-5555-4555-8555-555555555555" as UUID;
const createdAt = new Date("2026-10-23T12:00:00.000Z");
const updatedAt = new Date("2026-10-23T15:00:00.000Z");

const row: SportModel = {
    id,
    nombre: "Futbol",
    tipo_marcador: "goles",
    activo: true,
    created_at: createdAt,
    updated_at: updatedAt,
};

describe("SportModel", () => {
    it("mapea la fila de deportes a la entidad y de vuelta", () => {
        const sport = toSport(row);

        expect(toSportModel(sport, { createdAt, updatedAt })).toEqual(row);
    });
});
