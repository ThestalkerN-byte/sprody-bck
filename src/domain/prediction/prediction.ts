import { UUID } from "crypto";
import { IPrediction } from "./iPrediction.js";

export class Prediction implements IPrediction {
    constructor(
        public readonly id: UUID,
        public readonly matchId: UUID,
        public readonly userId: UUID,
        public readonly submittedByUserId: UUID,
        public readonly homeScore: number,
        public readonly awayScore: number,
        public readonly pointsAwarded: number | null,
    ) {}
}
