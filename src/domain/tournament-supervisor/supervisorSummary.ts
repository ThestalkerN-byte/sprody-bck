import { UUID } from "crypto";

/** Vista de lectura de un supervisor de torneo con sus datos de usuario. */
export interface SupervisorSummary {
    readonly userId: UUID;
    readonly email: string;
    readonly name: string;
    readonly lastName: string | null;
    readonly assignedAt: Date;
}
