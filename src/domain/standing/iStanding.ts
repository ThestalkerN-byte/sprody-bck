import { UUID } from "crypto";

export interface IStanding {
    readonly id: UUID;
    readonly tournamentId: UUID;
    readonly userId: UUID;
    readonly points: number;
    readonly exactHits: number;
    readonly place: number | null;
    readonly receivesPrize: boolean;
}
