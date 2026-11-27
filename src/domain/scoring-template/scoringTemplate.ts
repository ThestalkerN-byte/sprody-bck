import { UUID } from "crypto";
import { IScoringTemplate } from "./iScoringTemplate.js";

export class ScoringTemplate implements IScoringTemplate {
    constructor(
        public readonly id: UUID,
        public readonly sportId: UUID,
        public readonly ownerId: UUID | null,
        public readonly name: string,
        public readonly description: string | null,
        public readonly active: boolean,
    ) {}

    /** Plantilla del sistema (sin dueño), visible y usable por cualquier organizador. */
    get isSystem(): boolean {
        return this.ownerId === null;
    }
}
