import { UUID } from "crypto";
import {
    ITournament,
    type TieBreakCriterion,
    type TournamentFormat,
    type TournamentVisibility,
} from "./iTournament.js";

export class Tournament implements ITournament {
    constructor(
        public readonly id: UUID,
        public readonly organizerId: UUID,
        public readonly sportId: UUID,
        public readonly templateId: UUID | null,
        public readonly name: string,
        public readonly roundCount: number,
        public readonly format: TournamentFormat,
        public readonly visibility: TournamentVisibility,
        public readonly city: string | null,
        public readonly venue: string | null,
        public readonly predictionDeadline: Date | null,
        public readonly tieBreakCriterion: TieBreakCriterion,
        public readonly prizePlaces: number,
        public readonly invitationToken: string | null,
    ) {}
}
