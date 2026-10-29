import { UUID } from "crypto";
import { Session } from "./session.js";

export interface SessionModel {
    id: string;
    usuario_id: string;
    refresh_token_hash: string;
    expira_en: Date;
    revocada_en: Date | null;
    created_at: Date;
}

export function toSession(model: SessionModel): Session {
    return new Session(
        model.id as UUID,
        model.usuario_id as UUID,
        model.refresh_token_hash,
        model.expira_en,
        model.revocada_en,
    );
}

export function toSessionModel(session: Session, createdAt: Date): SessionModel {
    return {
        id: session.id,
        usuario_id: session.userId,
        refresh_token_hash: session.refreshTokenHash,
        expira_en: session.expiresAt,
        revocada_en: session.revokedAt,
        created_at: createdAt,
    };
}
