import { UUID } from "crypto";
import { Session } from "../session/session.js";

export abstract class SessionRepository {
    abstract insert(session: Session): Promise<void>;
    abstract revokeByHash(refreshTokenHash: string, revokedAt: Date): Promise<void>;
    abstract consumeValid(
        refreshTokenHash: string,
        now: Date,
    ): Promise<Session | null>;
    abstract revokeAllForUser(userId: UUID, revokedAt: Date): Promise<void>;
}
