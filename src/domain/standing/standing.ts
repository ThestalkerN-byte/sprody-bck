import { UUID } from "crypto";
import { IStanding } from "./iStanding.js";

export class Standing implements IStanding {
    constructor(
        public readonly id: UUID,
        public readonly tournamentId: UUID,
        public readonly userId: UUID,
        public readonly points: number,
        public readonly exactHits: number,
        public readonly place: number | null,
        public readonly receivesPrize: boolean,
    ) {}
}
