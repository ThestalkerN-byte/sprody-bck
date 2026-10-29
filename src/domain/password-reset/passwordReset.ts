import { UUID } from "crypto";
import { IPasswordReset } from "./iPasswordReset.js";

export class PasswordReset implements IPasswordReset {
    constructor(
        public readonly id: UUID,
        public readonly userId: UUID,
        public readonly tokenHash: string,
        public readonly expiresAt: Date,
        public readonly usedAt: Date | null,
    ) {}
}
