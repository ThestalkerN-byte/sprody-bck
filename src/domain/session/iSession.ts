import { UUID } from "crypto";

export interface ISession {
    readonly id: UUID;
    readonly userId: UUID;
    readonly refreshTokenHash: string;
    readonly expiresAt: Date;
    readonly revokedAt: Date | null;
}
