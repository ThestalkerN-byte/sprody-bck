import { UUID } from "crypto";

/** Lo mínimo de una plantilla para decidir si un torneo la puede usar. */
export interface TemplateUsabilityFacts {
    active: boolean;
    sportId: UUID;
    /** `null` = plantilla del sistema. */
    ownerId: UUID | null;
}

export type TemplateUsability = "ok" | "unavailable" | "wrong-sport";

/**
 * Regla única para POST/PATCH /torneos: una plantilla sirve si existe, está activa, es del sistema
 * o del organizador del torneo, y es del deporte del torneo.
 *
 * Inexistente, inactiva y **personalizada de otro organizador** dan el mismo resultado
 * (`unavailable`) a propósito: el error no confirma que exista una plantilla ajena. Por eso el
 * dueño se chequea antes que el deporte: una plantilla ajena nunca responde `wrong-sport`.
 */
export function templateUsableFor(
    template: TemplateUsabilityFacts | null,
    tournament: { sportId: UUID; organizerId: UUID },
): TemplateUsability {
    if (!template || !template.active) return "unavailable";
    if (template.ownerId !== null && template.ownerId !== tournament.organizerId) {
        return "unavailable";
    }
    if (template.sportId !== tournament.sportId) return "wrong-sport";
    return "ok";
}
