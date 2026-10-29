import { UUID } from "crypto";
import { PasswordReset } from "../password-reset/passwordReset.js";

export abstract class PasswordResetRepository {
    abstract invalidateActive(userId: UUID, usedAt: Date): Promise<void>;
    abstract insert(reset: PasswordReset): Promise<void>;
    abstract findValidByHash(
        tokenHash: string,
        now: Date,
    ): Promise<PasswordReset | null>;
    abstract markUsed(id: UUID, usedAt: Date): Promise<boolean>;
}
