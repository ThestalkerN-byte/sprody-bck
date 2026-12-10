import { UUID } from "crypto";
import {
    type TieBreakCriterion,
    type TournamentFormat,
    type TournamentStatus,
    type TournamentVisibility,
} from "./iTournament.js";
import { Tournament } from "./tournament.js";

export interface TournamentModel {
    id: string;
    organizador_id: string;
    deporte_id: string;
    plantilla_id: string | null;
    nombre: string;
    cantidad_rondas: number;
    formato: TournamentFormat;
    visibilidad: TournamentVisibility;
    ciudad: string | null;
    complejo: string | null;
    fecha_limite_pronosticos: Date | null;
    criterio_desempate: TieBreakCriterion;
    puestos_con_premio: number;
    token_invitacion: string | null;
    descripcion: string | null;
    estado?: TournamentStatus;
    /** Opcionales para tolerar filas armadas a mano en tests anteriores a la columna. */
    costo_inscripcion?: number | null;
    alias_transferencia?: string | null;
    created_at: Date;
    updated_at: Date;
}

export function toTournament(model: TournamentModel): Tournament {
    return new Tournament(
        model.id as UUID,
        model.organizador_id as UUID,
        model.deporte_id as UUID,
        model.plantilla_id as UUID | null,
        model.nombre,
        model.cantidad_rondas,
        model.formato,
        model.visibilidad,
        model.ciudad,
        model.complejo,
        model.fecha_limite_pronosticos,
        model.criterio_desempate,
        model.puestos_con_premio,
        model.token_invitacion,
        model.descripcion ?? null,
        model.estado ?? "activo",
        model.costo_inscripcion ?? null,
        model.alias_transferencia ?? null,
    );
}

export function toTournamentModel(
    tournament: Tournament,
    timestamps: { createdAt: Date; updatedAt: Date },
): TournamentModel {
    return {
        id: tournament.id,
        organizador_id: tournament.organizerId,
        deporte_id: tournament.sportId,
        plantilla_id: tournament.templateId,
        nombre: tournament.name,
        cantidad_rondas: tournament.roundCount,
        formato: tournament.format,
        visibilidad: tournament.visibility,
        ciudad: tournament.city,
        complejo: tournament.venue,
        fecha_limite_pronosticos: tournament.predictionDeadline,
        criterio_desempate: tournament.tieBreakCriterion,
        puestos_con_premio: tournament.prizePlaces,
        token_invitacion: tournament.invitationToken,
        descripcion: tournament.description,
        estado: tournament.status,
        costo_inscripcion: tournament.entryFee,
        alias_transferencia: tournament.transferAlias,
        created_at: timestamps.createdAt,
        updated_at: timestamps.updatedAt,
    };
}
