import { UUID } from "crypto";
import { toSession, toSessionModel, type SessionModel } from "./session.model.js";

const createdAt = new Date("2026-10-23T12:00:00.000Z");
const expiresAt = new Date("2026-10-30T12:00:00.000Z");

const row: SessionModel = {
    id: "55555555-5555-4555-8555-555555555555" as UUID,
    usuario_id: "11111111-1111-4111-8111-111111111111" as UUID,
    refresh_token_hash: "abc",
    expira_en: expiresAt,
    revocada_en: null,
    created_at: createdAt,
};

describe("SessionModel", () => {
    it("mapea la fila de sesiones de ida y vuelta", () => {
        expect(toSessionModel(toSession(row), createdAt)).toEqual(row);
    });
});
