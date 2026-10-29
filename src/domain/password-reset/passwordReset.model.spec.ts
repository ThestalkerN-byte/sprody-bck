import { UUID } from "crypto";
import {
    toPasswordReset,
    toPasswordResetModel,
    type PasswordResetModel,
} from "./passwordReset.model.js";

const createdAt = new Date("2026-10-23T12:00:00.000Z");
const expiresAt = new Date("2026-10-23T12:30:00.000Z");

const row: PasswordResetModel = {
    id: "66666666-6666-4666-8666-666666666666" as UUID,
    usuario_id: "11111111-1111-4111-8111-111111111111" as UUID,
    token_hash: "abc",
    expira_en: expiresAt,
    usado_en: null,
    created_at: createdAt,
};

describe("PasswordResetModel", () => {
    it("mapea la fila de recuperaciones de ida y vuelta", () => {
        expect(toPasswordResetModel(toPasswordReset(row), createdAt)).toEqual(row);
    });
});
