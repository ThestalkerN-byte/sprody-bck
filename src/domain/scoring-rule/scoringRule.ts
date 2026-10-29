import { UUID } from "crypto";
import { IScoringRule, type ScoringRuleCode } from "./iScoringRule.js";

export class ScoringRule implements IScoringRule {
    constructor(
        public readonly id: UUID,
        public readonly templateId: UUID,
        public readonly code: ScoringRuleCode,
        public readonly points: number,
    ) {}
}
