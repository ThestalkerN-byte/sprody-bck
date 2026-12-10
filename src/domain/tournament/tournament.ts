import { UUID } from "crypto";
import {
    ITournament,
    type TieBreakCriterion,
    type TournamentFormat,
    type TournamentStatus,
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
        public readonly description: string | null = null,
        public readonly status: TournamentStatus = "activo",
        public readonly entryFee: number | null = null,
        public readonly transferAlias: string | null = null,
    ) {}

    get isFinished(): boolean {
        return this.status === "finalizado";
    }

    /** Devuelve una instancia nueva con los campos indicados cambiados. */
    with(changes: Partial<Omit<ITournament, "id">>): Tournament {
        const next = { ...this, ...changes };
        return new Tournament(
            next.id,
            next.organizerId,
            next.sportId,
            next.templateId,
            next.name,
            next.roundCount,
            next.format,
            next.visibility,
            next.city,
            next.venue,
            next.predictionDeadline,
            next.tieBreakCriterion,
            next.prizePlaces,
            next.invitationToken,
            next.description,
            next.status,
            next.entryFee,
            next.transferAlias,
        );
    }
}
