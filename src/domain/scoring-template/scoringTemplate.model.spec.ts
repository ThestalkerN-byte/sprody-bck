import { UUID } from "crypto";
import {
    toScoringTemplate,
    toScoringTemplateModel,
    type ScoringTemplateModel,
} from "./scoringTemplate.model.js";

const id = "66666666-6666-4666-8666-666666666666" as UUID;
const createdAt = new Date("2026-10-23T12:00:00.000Z");
const updatedAt = new Date("2026-10-23T15:00:00.000Z");

const row: ScoringTemplateModel = {
    id,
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
});
