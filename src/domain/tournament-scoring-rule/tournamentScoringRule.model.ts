import { UUID } from "crypto";
import { type ScoringRuleCode } from "../scoring-rule/iScoringRule.js";
import { TournamentScoringRule } from "./tournamentScoringRule.js";

export interface TournamentScoringRuleModel {
    id: string;
    torneo_id: string;
    codigo: ScoringRuleCode;
    puntos: number;
}

export function toTournamentScoringRule(
    model: TournamentScoringRuleModel,
): TournamentScoringRule {
    return new TournamentScoringRule(
        model.id as UUID,
        model.torneo_id as UUID,
        model.codigo,
        model.puntos,
    );
}

export function toTournamentScoringRuleModel(
    rule: TournamentScoringRule,
): TournamentScoringRuleModel {
    return {
        id: rule.id,
        torneo_id: rule.tournamentId,
        codigo: rule.code,
        puntos: rule.points,
    };
}
