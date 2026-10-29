import { UUID } from "crypto";
import {
    toTournamentSupervisor,
    toTournamentSupervisorModel,
    type TournamentSupervisorModel,
} from "./tournamentSupervisor.model.js";

const tournamentId = "88888888-8888-4888-8888-888888888888" as UUID;
const userId = "22222222-2222-4222-8222-222222222222" as UUID;
const assignedAt = new Date("2026-10-23T12:00:00.000Z");

const row: TournamentSupervisorModel = {
    torneo_id: tournamentId,
    usuario_id: userId,
    asignado_en: assignedAt,
};

describe("TournamentSupervisorModel", () => {
    it("mapea la fila de torneo_supervisores a la entidad y de vuelta", () => {
        expect(toTournamentSupervisorModel(toTournamentSupervisor(row))).toEqual(row);
    });
});
