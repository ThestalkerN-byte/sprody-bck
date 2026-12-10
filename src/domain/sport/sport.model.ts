import { UUID } from "crypto";
import { Sport } from "./sport.js";
import { type MarkerType } from "./iSport.js";

export interface SportModel {
    id: string;
    nombre: string;
    tipo_marcador: MarkerType;
    activo: boolean;
    created_at: Date;
    updated_at: Date;
}

export function toSport(model: Omit<SportModel, "created_at" | "updated_at">): Sport {
    return new Sport(
        model.id as UUID,
        model.nombre,
        model.tipo_marcador,
        model.activo,
    );
}

export function toSportModel(
    sport: Sport,
    timestamps: { createdAt: Date; updatedAt: Date },
): SportModel {
    return {
        id: sport.id,
        nombre: sport.name,
        tipo_marcador: sport.markerType,
        activo: sport.active,
        created_at: timestamps.createdAt,
        updated_at: timestamps.updatedAt,
    };
}
