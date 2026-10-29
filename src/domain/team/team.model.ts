import { UUID } from "crypto";
import { Team } from "./team.js";

export interface TeamModel {
    id: string;
    nombre: string;
    created_at: Date;
    updated_at: Date;
}

export function toTeam(model: TeamModel): Team {
    return new Team(model.id as UUID, model.nombre);
}

export function toTeamModel(
    team: Team,
    timestamps: { createdAt: Date; updatedAt: Date },
): TeamModel {
    return {
        id: team.id,
        nombre: team.name,
        created_at: timestamps.createdAt,
        updated_at: timestamps.updatedAt,
    };
}
