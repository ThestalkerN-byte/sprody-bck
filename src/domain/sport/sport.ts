import { UUID } from "crypto";
import { ISport, type MarkerType } from "./iSport.js";

export class Sport implements ISport {
    constructor(
        public readonly id: UUID,
        public readonly name: string,
        public readonly markerType: MarkerType,
        public readonly active: boolean,
    ) {}
}
