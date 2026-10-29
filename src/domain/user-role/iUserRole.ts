import { UUID } from "crypto";

export interface IUserRole {
    readonly userId: UUID;
    readonly roleId: UUID;
    readonly assignedAt: Date;
}
