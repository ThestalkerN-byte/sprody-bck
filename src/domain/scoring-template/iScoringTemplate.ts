import { UUID } from "crypto";

export interface IScoringTemplate {
    readonly id: UUID;
    readonly name: string;
    readonly description: string | null;
    readonly active: boolean;
}
