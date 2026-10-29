import { UUID } from "crypto";

export interface ITournamentFavorite {
    readonly tournamentId: UUID;
    readonly userId: UUID;
    readonly markedAt: Date;
}
