import { UUID } from "crypto";
import { type ScoringRuleCode } from "../scoring-rule/iScoringRule.js";
import { ITournamentScoringRule } from "./iTournamentScoringRule.js";

export class TournamentScoringRule implements ITournamentScoringRule {
    constructor(
        public readonly id: UUID,
        public readonly tournamentId: UUID,
        public readonly code: ScoringRuleCode,
        public readonly points: number,
    ) {}
}
