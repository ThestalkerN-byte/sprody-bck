import { UUID } from "crypto";
import {
    toTournamentParticipant,
    toTournamentParticipantModel,
    type TournamentParticipantModel,
} from "./tournamentParticipant.model.js";

const tournamentId = "88888888-8888-4888-8888-888888888888" as UUID;
const userId = "11111111-1111-4111-8111-111111111111" as UUID;
const joinedAt = new Date("2026-10-23T12:00:00.000Z");

const row: TournamentParticipantModel = {
    torneo_id: tournamentId,
    usuario_id: userId,
    fecha_alta: joinedAt,
};

describe("TournamentParticipantModel", () => {
    it("mapea la fila de torneo_participantes a la entidad y de vuelta", () => {
        expect(toTournamentParticipantModel(toTournamentParticipant(row))).toEqual(row);
    });
});
