import { UUID } from "crypto";
import { ITournamentSupervisor } from "./iTournamentSupervisor.js";

export class TournamentSupervisor implements ITournamentSupervisor {
    constructor(
        public readonly tournamentId: UUID,
        public readonly userId: UUID,
        public readonly assignedAt: Date,
    ) {}
}
