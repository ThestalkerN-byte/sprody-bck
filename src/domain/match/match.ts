import { UUID } from "crypto";
import { IMatch, type MatchStatus } from "./iMatch.js";

export class Match implements IMatch {
    constructor(
        public readonly id: UUID,
        public readonly roundId: UUID,
        public readonly homeTournamentTeamId: UUID,
        public readonly awayTournamentTeamId: UUID,
        public readonly scheduledAt: Date | null,
        public readonly homeScore: number | null,
        public readonly awayScore: number | null,
        public readonly status: MatchStatus,
    ) {}
}
