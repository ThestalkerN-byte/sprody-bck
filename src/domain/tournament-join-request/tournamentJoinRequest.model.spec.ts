import { UUID } from "crypto";
import {
    toTournamentJoinRequest,
    toTournamentJoinRequestModel,
    type TournamentJoinRequestModel,
} from "./tournamentJoinRequest.model.js";

const row: TournamentJoinRequestModel = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" as UUID,
    torneo_id: "88888888-8888-4888-8888-888888888888",
    usuario_id: "11111111-1111-4111-8111-111111111111",
    estado: "aceptada",
    solicitada_en: new Date("2026-10-23T12:00:00.000Z"),
    resuelta_en: new Date("2026-10-24T12:00:00.000Z"),
    resuelta_por: "22222222-2222-4222-8222-222222222222",
};

describe("TournamentJoinRequestModel", () => {
    it("mapea la fila de torneo_solicitudes a la entidad y de vuelta", () => {
        expect(toTournamentJoinRequestModel(toTournamentJoinRequest(row))).toEqual(row);
    });

    it("mantiene nulos una solicitud pendiente", () => {
        const pending = { ...row, estado: "pendiente", resuelta_en: null, resuelta_por: null };
        expect(toTournamentJoinRequestModel(toTournamentJoinRequest(pending))).toEqual(pending);
    });
});
