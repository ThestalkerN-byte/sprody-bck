import { UUID } from "crypto";
import { ScoringTemplate } from "./scoringTemplate.js";

export interface ScoringTemplateModel {
    id: string;
    nombre: string;
    descripcion: string | null;
    activa: boolean;
    created_at: Date;
    updated_at: Date;
}

export function toScoringTemplate(model: ScoringTemplateModel): ScoringTemplate {
    return new ScoringTemplate(
        model.id as UUID,
        model.nombre,
        model.descripcion,
        model.activa,
    );
}

export function toScoringTemplateModel(
    template: ScoringTemplate,
    timestamps: { createdAt: Date; updatedAt: Date },
): ScoringTemplateModel {
    return {
        id: template.id,
        nombre: template.name,
        descripcion: template.description,
        activa: template.active,
        created_at: timestamps.createdAt,
        updated_at: timestamps.updatedAt,
    };
}
