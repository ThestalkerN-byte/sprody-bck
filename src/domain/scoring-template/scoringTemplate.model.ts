import { UUID } from "crypto";
import { ScoringTemplate } from "./scoringTemplate.js";

export interface ScoringTemplateModel {
    id: string;
    deporte_id: string;
    organizador_id: string | null;
    nombre: string;
    descripcion: string | null;
    activa: boolean;
    created_at: Date;
    updated_at: Date;
}

export function toScoringTemplate(
    model: Omit<ScoringTemplateModel, "created_at" | "updated_at">,
): ScoringTemplate {
    return new ScoringTemplate(
        model.id as UUID,
        model.deporte_id as UUID,
        model.organizador_id as UUID | null,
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
        deporte_id: template.sportId,
        organizador_id: template.ownerId,
        nombre: template.name,
        descripcion: template.description,
        activa: template.active,
        created_at: timestamps.createdAt,
        updated_at: timestamps.updatedAt,
    };
}
