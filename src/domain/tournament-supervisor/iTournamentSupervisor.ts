import { UUID } from "crypto";

export interface ITournamentSupervisor {
    readonly tournamentId: UUID;
    readonly userId: UUID;
    readonly assignedAt: Date;
}
