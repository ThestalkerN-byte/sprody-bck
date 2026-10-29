import { UUID } from "crypto";

export interface IPasswordReset {
    readonly id: UUID;
    readonly userId: UUID;
    readonly tokenHash: string;
    readonly expiresAt: Date;
    readonly usedAt: Date | null;
}
