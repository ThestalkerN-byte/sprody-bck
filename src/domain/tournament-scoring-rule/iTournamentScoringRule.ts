import { UUID } from "crypto";
import { type ScoringRuleCode } from "../scoring-rule/iScoringRule.js";

export interface ITournamentScoringRule {
    readonly id: UUID;
    readonly tournamentId: UUID;
    readonly code: ScoringRuleCode;
    readonly points: number;
}
