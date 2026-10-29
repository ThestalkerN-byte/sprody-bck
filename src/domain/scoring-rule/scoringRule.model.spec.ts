import { UUID } from "crypto";
import { toScoringRule, toScoringRuleModel, type ScoringRuleModel } from "./scoringRule.model.js";

const id = "77777777-7777-4777-8777-777777777777" as UUID;
const templateId = "66666666-6666-4666-8666-666666666666" as UUID;

const row: ScoringRuleModel = {
    id,
    plantilla_id: templateId,
    codigo: "resultado_exacto",
    puntos: 5,
};

describe("ScoringRuleModel", () => {
    it("mapea la fila de reglas_puntuacion a la entidad y de vuelta", () => {
        expect(toScoringRuleModel(toScoringRule(row))).toEqual(row);
    });
});
