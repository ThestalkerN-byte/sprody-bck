import { randomUUID, type UUID } from "crypto";
import { templateUsableFor } from "./template-usability.js";

const sportId = randomUUID() as UUID;
const otherSport = randomUUID() as UUID;
const organizerId = randomUUID() as UUID;
const other = randomUUID() as UUID;
const tournament = { sportId, organizerId };

describe("templateUsableFor", () => {
    it("del sistema y del deporte: ok", () => {
        expect(templateUsableFor({ active: true, sportId, ownerId: null }, tournament)).toBe("ok");
    });

    it("propia del organizador y del deporte: ok", () => {
        expect(templateUsableFor({ active: true, sportId, ownerId: organizerId }, tournament)).toBe("ok");
    });

    it("ajena: unavailable, igual que una inexistente (d25)", () => {
        expect(templateUsableFor({ active: true, sportId, ownerId: other }, tournament)).toBe("unavailable");
        expect(templateUsableFor(null, tournament)).toBe("unavailable");
    });

    it("ajena y de otro deporte: unavailable, nunca wrong-sport", () => {
        expect(
            templateUsableFor({ active: true, sportId: otherSport, ownerId: other }, tournament),
        ).toBe("unavailable");
    });

    it("de otro deporte: wrong-sport", () => {
        expect(templateUsableFor({ active: true, sportId: otherSport, ownerId: null }, tournament)).toBe(
            "wrong-sport",
        );
        expect(
            templateUsableFor({ active: true, sportId: otherSport, ownerId: organizerId }, tournament),
        ).toBe("wrong-sport");
    });

    it("inactiva: unavailable", () => {
        expect(templateUsableFor({ active: false, sportId, ownerId: null }, tournament)).toBe("unavailable");
        expect(templateUsableFor({ active: false, sportId, ownerId: organizerId }, tournament)).toBe(
            "unavailable",
        );
    });
});
