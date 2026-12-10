import { UUID } from "crypto";

export interface IScoringTemplate {
    readonly id: UUID;
    /** Deporte al que pertenece la plantilla. */
    readonly sportId: UUID;
    /** Dueño de una plantilla personalizada; `null` = plantilla del sistema. */
    readonly ownerId: UUID | null;
    readonly name: string;
    readonly description: string | null;
    readonly active: boolean;
}
