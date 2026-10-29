import { UUID } from "crypto";
import { IUserRole } from "./iUserRole.js";

export class UserRole implements IUserRole {
    constructor(
        public readonly userId: UUID,
        public readonly roleId: UUID,
        public readonly assignedAt: Date,
    ) {}
}
