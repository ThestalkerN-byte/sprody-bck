import { UUID } from "crypto";

export type JoinRequestStatus = "pendiente" | "aceptada" | "rechazada";

export interface ITournamentJoinRequest {
    readonly id: UUID;
    readonly tournamentId: UUID;
    readonly userId: UUID;
    readonly status: JoinRequestStatus;
    readonly requestedAt: Date;
    readonly resolvedAt: Date | null;
    readonly resolvedBy: UUID | null;
}
