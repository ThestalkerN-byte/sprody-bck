import { UUID } from "crypto";

export interface ITournamentTeam {
    readonly id: UUID;
    readonly tournamentId: UUID;
    readonly teamId: UUID;
    readonly userId: UUID | null;
}
