import { UUID } from "crypto";
import {
    toScoringTemplate,
    toScoringTemplateModel,
    type ScoringTemplateModel,
} from "./scoringTemplate.model.js";

const id = "66666666-6666-4666-8666-666666666666" as UUID;
const sportId = "55555555-5555-4555-8555-555555555555" as UUID;
const ownerId = "22222222-2222-4222-8222-222222222222" as UUID;
const createdAt = new Date("2026-10-23T12:00:00.000Z");
const updatedAt = new Date("2026-10-23T15:00:00.000Z");

const row: ScoringTemplateModel = {
    id,
    deporte_id: sportId,
    organizador_id: null,
    nombre: "Clasico",
    descripcion: null,
    activa: true,
    created_at: createdAt,
    updated_at: updatedAt,
};

describe("ScoringTemplateModel", () => {
    it("mapea la fila de plantillas_puntuacion a la entidad y de vuelta", () => {
        const template = toScoringTemplate(row);

        expect(toScoringTemplateModel(template, { createdAt, updatedAt })).toEqual(row);
    });

    it("sin organizador es del sistema; con organizador es personalizada", () => {
        expect(toScoringTemplate(row).isSystem).toBe(true);
        const own = toScoringTemplate({ ...row, organizador_id: ownerId });
        expect(own.isSystem).toBe(false);
        expect(own.ownerId).toBe(ownerId);
        expect(own.sportId).toBe(sportId);
    });
});
