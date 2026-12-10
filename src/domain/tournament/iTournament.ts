import { UUID } from "crypto";

export type TournamentFormat = "liga" | "eliminacion" | "grupos";
export type TournamentVisibility = "publico" | "privado";
export type TieBreakCriterion = "puntos_aciertos_fecha";
/** Ciclo de vida del torneo: "finalizado" es definitivo (no hay endpoint para reabrir). */
export type TournamentStatus = "activo" | "finalizado";

export interface ITournament {
    readonly id: UUID;
    readonly organizerId: UUID;
    readonly sportId: UUID;
    readonly templateId: UUID | null;
    readonly name: string;
    readonly roundCount: number;
    readonly format: TournamentFormat;
    readonly visibility: TournamentVisibility;
    readonly city: string | null;
    readonly venue: string | null;
    readonly predictionDeadline: Date | null;
    readonly tieBreakCriterion: TieBreakCriterion;
    readonly prizePlaces: number;
    readonly invitationToken: string | null;
    readonly description: string | null;
    readonly status: TournamentStatus;
    /** Costo de inscripción en pesos enteros; null = gratis. Solo torneos privados. */
    readonly entryFee: number | null;
    /** Alias BCRA o CBU/CVU para transferir la inscripción; va siempre junto con `entryFee`. */
    readonly transferAlias: string | null;
}
