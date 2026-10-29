import { UUID } from "crypto";
import { ITournamentFavorite } from "./iTournamentFavorite.js";

export class TournamentFavorite implements ITournamentFavorite {
    constructor(
        public readonly tournamentId: UUID,
        public readonly userId: UUID,
        public readonly markedAt: Date,
    ) {}
}
