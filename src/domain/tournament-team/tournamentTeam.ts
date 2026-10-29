import { UUID } from "crypto";
import { ITournamentTeam } from "./iTournamentTeam.js";

export class TournamentTeam implements ITournamentTeam {
    constructor(
        public readonly id: UUID,
        public readonly tournamentId: UUID,
        public readonly teamId: UUID,
        public readonly userId: UUID | null,
    ) {}
}
