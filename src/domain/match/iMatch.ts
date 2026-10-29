import { UUID } from "crypto";

export type MatchStatus = "pendiente" | "jugado";

export interface IMatch {
    readonly id: UUID;
    readonly roundId: UUID;
    readonly homeTournamentTeamId: UUID;
    readonly awayTournamentTeamId: UUID;
    readonly scheduledAt: Date | null;
    readonly homeScore: number | null;
    readonly awayScore: number | null;
    readonly status: MatchStatus;
}
