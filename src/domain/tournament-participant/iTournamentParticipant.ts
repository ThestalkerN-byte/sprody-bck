import { UUID } from "crypto";

export interface ITournamentParticipant {
    readonly tournamentId: UUID;
    readonly userId: UUID;
    readonly joinedAt: Date;
}
