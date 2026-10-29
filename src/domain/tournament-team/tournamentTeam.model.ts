import { UUID } from "crypto";
import { TournamentTeam } from "./tournamentTeam.js";

export interface TournamentTeamModel {
    id: string;
    torneo_id: string;
    equipo_id: string;
    usuario_id: string | null;
    created_at: Date;
}

export function toTournamentTeam(model: TournamentTeamModel): TournamentTeam {
    return new TournamentTeam(
        model.id as UUID,
        model.torneo_id as UUID,
        model.equipo_id as UUID,
        model.usuario_id as UUID | null,
    );
}

export function toTournamentTeamModel(
    tournamentTeam: TournamentTeam,
    createdAt: Date,
): TournamentTeamModel {
    return {
        id: tournamentTeam.id,
        torneo_id: tournamentTeam.tournamentId,
        equipo_id: tournamentTeam.teamId,
        usuario_id: tournamentTeam.userId,
        created_at: createdAt,
    };
}
