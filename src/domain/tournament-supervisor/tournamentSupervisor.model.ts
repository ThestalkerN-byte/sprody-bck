import { UUID } from "crypto";
import { TournamentSupervisor } from "./tournamentSupervisor.js";

export interface TournamentSupervisorModel {
    torneo_id: string;
    usuario_id: string;
    asignado_en: Date;
}

export function toTournamentSupervisor(
    model: TournamentSupervisorModel,
): TournamentSupervisor {
    return new TournamentSupervisor(
        model.torneo_id as UUID,
        model.usuario_id as UUID,
        model.asignado_en,
    );
}

export function toTournamentSupervisorModel(
    supervisor: TournamentSupervisor,
): TournamentSupervisorModel {
    return {
        torneo_id: supervisor.tournamentId,
        usuario_id: supervisor.userId,
        asignado_en: supervisor.assignedAt,
    };
}
