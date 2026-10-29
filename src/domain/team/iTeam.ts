import { UUID } from "crypto";

export interface ITeam {
    readonly id: UUID;
    readonly name: string;
}
