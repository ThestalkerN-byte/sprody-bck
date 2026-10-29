import { UUID } from "crypto";
import { IScoringTemplate } from "./iScoringTemplate.js";

export class ScoringTemplate implements IScoringTemplate {
    constructor(
        public readonly id: UUID,
        public readonly name: string,
        public readonly description: string | null,
        public readonly active: boolean,
    ) {}
}
