import { UUID } from "crypto";
import {
    toTournamentScoringRule,
    toTournamentScoringRuleModel,
    type TournamentScoringRuleModel,
} from "./tournamentScoringRule.model.js";

const id = "99999999-9999-4999-8999-999999999999" as UUID;
const tournamentId = "88888888-8888-4888-8888-888888888888" as UUID;

const row: TournamentScoringRuleModel = {
    id,
    torneo_id: tournamentId,
    codigo: "acierto_ganador",
    puntos: 3,
};

describe("TournamentScoringRuleModel", () => {
    it("mapea la fila de torneo_reglas_puntuacion a la entidad y de vuelta", () => {
        expect(toTournamentScoringRuleModel(toTournamentScoringRule(row))).toEqual(row);
    });
});
