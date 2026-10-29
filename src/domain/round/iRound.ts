import { UUID } from "crypto";

export interface IRound {
    readonly id: UUID;
    readonly tournamentId: UUID;
    readonly number: number;
}
