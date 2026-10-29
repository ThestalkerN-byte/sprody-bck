import { UUID } from "crypto";
import {
    toTournamentTeam,
    toTournamentTeamModel,
    type TournamentTeamModel,
} from "./tournamentTeam.model.js";

const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" as UUID;
const tournamentId = "88888888-8888-4888-8888-888888888888" as UUID;
const teamId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" as UUID;
const createdAt = new Date("2026-10-23T12:00:00.000Z");

const row: TournamentTeamModel = {
    id,
    torneo_id: tournamentId,
    equipo_id: teamId,
    usuario_id: null,
    created_at: createdAt,
};

describe("TournamentTeamModel", () => {
    it("mapea la fila de torneo_equipos a la entidad y de vuelta", () => {
        const tournamentTeam = toTournamentTeam(row);

        expect(toTournamentTeamModel(tournamentTeam, createdAt)).toEqual(row);
    });
});
