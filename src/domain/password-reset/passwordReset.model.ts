import { UUID } from "crypto";
import { PasswordReset } from "./passwordReset.js";

export interface PasswordResetModel {
    id: string;
    usuario_id: string;
    token_hash: string;
    expira_en: Date;
    usado_en: Date | null;
    created_at: Date;
}

export function toPasswordReset(model: PasswordResetModel): PasswordReset {
    return new PasswordReset(
        model.id as UUID,
        model.usuario_id as UUID,
        model.token_hash,
        model.expira_en,
        model.usado_en,
    );
}

export function toPasswordResetModel(
    reset: PasswordReset,
    createdAt: Date,
): PasswordResetModel {
    return {
        id: reset.id,
        usuario_id: reset.userId,
        token_hash: reset.tokenHash,
        expira_en: reset.expiresAt,
        usado_en: reset.usedAt,
        created_at: createdAt,
    };
}
