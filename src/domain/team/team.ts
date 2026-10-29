import { UUID } from "crypto";
import { ITeam } from "./iTeam.js";

export class Team implements ITeam {
    constructor(
        public readonly id: UUID,
        public readonly name: string,
    ) {}
}
