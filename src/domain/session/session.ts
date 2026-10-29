import { UUID } from "crypto";
import { ISession } from "./iSession.js";

export class Session implements ISession {
    constructor(
        public readonly id: UUID,
        public readonly userId: UUID,
        public readonly refreshTokenHash: string,
        public readonly expiresAt: Date,
        public readonly revokedAt: Date | null,
    ) {}
}
