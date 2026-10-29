import { UUID } from "crypto";
import { toMatch, toMatchModel, type MatchModel } from "./match.model.js";

const id = "dddddddd-dddd-4ddd-8ddd-dddddddddddd" as UUID;
const roundId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc" as UUID;
const homeTournamentTeamId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" as UUID;
const awayTournamentTeamId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" as UUID;
const createdAt = new Date("2026-10-23T12:00:00.000Z");
const updatedAt = new Date("2026-10-23T15:00:00.000Z");

const row: MatchModel = {
    id,
    ronda_id: roundId,
    torneo_equipo_local_id: homeTournamentTeamId,
    torneo_equipo_visitante_id: awayTournamentTeamId,
    fecha: null,
    marcador_local: null,
    marcador_visitante: null,
    estado: "pendiente",
    created_at: createdAt,
    updated_at: updatedAt,
};

describe("MatchModel", () => {
    it("mapea la fila de partidos a la entidad y de vuelta", () => {
        const match = toMatch(row);

        expect(toMatchModel(match, { createdAt, updatedAt })).toEqual(row);
    });
});
