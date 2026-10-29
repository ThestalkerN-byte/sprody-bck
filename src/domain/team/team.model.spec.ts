import { UUID } from "crypto";
import { toTeam, toTeamModel, type TeamModel } from "./team.model.js";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" as UUID;
const createdAt = new Date("2026-10-23T12:00:00.000Z");
const updatedAt = new Date("2026-10-23T15:00:00.000Z");

const row: TeamModel = {
    id,
    nombre: "River",
    created_at: createdAt,
    updated_at: updatedAt,
};

describe("TeamModel", () => {
    it("mapea la fila de equipos a la entidad y de vuelta", () => {
        const team = toTeam(row);

        expect(toTeamModel(team, { createdAt, updatedAt })).toEqual(row);
    });
});
