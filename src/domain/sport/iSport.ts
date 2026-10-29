import { UUID } from "crypto";

export type MarkerType = "goles" | "puntos" | "sets";

export interface ISport {
    readonly id: UUID;
    readonly name: string;
    readonly markerType: MarkerType;
    readonly active: boolean;
}
