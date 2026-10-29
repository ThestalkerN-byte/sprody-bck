import { UUID } from "crypto";
import { type ScoringRuleCode } from "./iScoringRule.js";
import { ScoringRule } from "./scoringRule.js";

export interface ScoringRuleModel {
    id: string;
    plantilla_id: string;
    codigo: ScoringRuleCode;
    puntos: number;
}

export function toScoringRule(model: ScoringRuleModel): ScoringRule {
    return new ScoringRule(
        model.id as UUID,
        model.plantilla_id as UUID,
        model.codigo,
        model.puntos,
    );
}

export function toScoringRuleModel(rule: ScoringRule): ScoringRuleModel {
    return {
        id: rule.id,
        plantilla_id: rule.templateId,
        codigo: rule.code,
        puntos: rule.points,
    };
}
