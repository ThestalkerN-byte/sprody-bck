import { UUID } from "crypto";
import { ITournamentParticipant } from "./iTournamentParticipant.js";

export class TournamentParticipant implements ITournamentParticipant {
    constructor(
        public readonly tournamentId: UUID,
        public readonly userId: UUID,
        public readonly joinedAt: Date,
    ) {}
}
