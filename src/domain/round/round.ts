import { UUID } from "crypto";
import { IRound } from "./iRound.js";

export class Round implements IRound {
    constructor(
        public readonly id: UUID,
        public readonly tournamentId: UUID,
        public readonly number: number,
    ) {}
}
