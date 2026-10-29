import { UUID } from "crypto";
import { type MatchStatus } from "./iMatch.js";
import { Match } from "./match.js";

export interface MatchModel {
    id: string;
    ronda_id: string;
    torneo_equipo_local_id: string;
    torneo_equipo_visitante_id: string;
    fecha: Date | null;
    marcador_local: number | null;
    marcador_visitante: number | null;
    estado: MatchStatus;
    created_at: Date;
    updated_at: Date;
}

export function toMatch(model: MatchModel): Match {
    return new Match(
        model.id as UUID,
        model.ronda_id as UUID,
        model.torneo_equipo_local_id as UUID,
        model.torneo_equipo_visitante_id as UUID,
        model.fecha,
        model.marcador_local,
        model.marcador_visitante,
        model.estado,
    );
}

export function toMatchModel(
    match: Match,
    timestamps: { createdAt: Date; updatedAt: Date },
): MatchModel {
    return {
        id: match.id,
        ronda_id: match.roundId,
        torneo_equipo_local_id: match.homeTournamentTeamId,
        torneo_equipo_visitante_id: match.awayTournamentTeamId,
        fecha: match.scheduledAt,
        marcador_local: match.homeScore,
        marcador_visitante: match.awayScore,
        estado: match.status,
        created_at: timestamps.createdAt,
        updated_at: timestamps.updatedAt,
    };
}
