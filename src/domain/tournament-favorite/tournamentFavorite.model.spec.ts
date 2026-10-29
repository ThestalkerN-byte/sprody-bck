import { UUID } from "crypto";
import {
    toTournamentFavorite,
    toTournamentFavoriteModel,
    type TournamentFavoriteModel,
} from "./tournamentFavorite.model.js";

const tournamentId = "88888888-8888-4888-8888-888888888888" as UUID;
const userId = "11111111-1111-4111-8111-111111111111" as UUID;
const markedAt = new Date("2026-10-23T12:00:00.000Z");

const row: TournamentFavoriteModel = {
    torneo_id: tournamentId,
    usuario_id: userId,
    marcado_en: markedAt,
};

describe("TournamentFavoriteModel", () => {
    it("mapea la fila de torneo_favoritos a la entidad y de vuelta", () => {
        expect(toTournamentFavoriteModel(toTournamentFavorite(row))).toEqual(row);
    });
});
