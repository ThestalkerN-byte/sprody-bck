import { UUID } from "crypto";
import { IRole } from "./iRole.js";

export class Role implements IRole {
    constructor(
        public readonly id: UUID,
        public readonly name: IRole["name"],
    ) {}
}
