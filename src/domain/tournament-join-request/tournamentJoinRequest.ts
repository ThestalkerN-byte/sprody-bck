import { UUID } from "crypto";
import {
    ITournamentJoinRequest,
    type JoinRequestStatus,
} from "./iTournamentJoinRequest.js";

export class TournamentJoinRequest implements ITournamentJoinRequest {
    constructor(
        public readonly id: UUID,
        public readonly tournamentId: UUID,
        public readonly userId: UUID,
        public readonly status: JoinRequestStatus,
        public readonly requestedAt: Date,
        public readonly resolvedAt: Date | null,
        public readonly resolvedBy: UUID | null,
    ) {}
}
