import { UUID } from "crypto";

export interface IPrediction {
    readonly id: UUID;
    readonly matchId: UUID;
    readonly userId: UUID;
    readonly submittedByUserId: UUID;
    readonly homeScore: number;
    readonly awayScore: number;
    readonly pointsAwarded: number | null;
}
