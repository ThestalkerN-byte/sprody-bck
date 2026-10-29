import { UUID } from "crypto";

export type ScoringRuleCode = "resultado_exacto" | "acierto_ganador";

export interface IScoringRule {
    readonly id: UUID;
    readonly templateId: UUID;
    readonly code: ScoringRuleCode;
    readonly points: number;
}
