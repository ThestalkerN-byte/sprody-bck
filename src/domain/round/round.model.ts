import { UUID } from "crypto";
import { Round } from "./round.js";

export interface RoundModel {
    id: string;
    torneo_id: string;
    numero: number;
    created_at: Date;
}

export function toRound(model: RoundModel): Round {
    return new Round(model.id as UUID, model.torneo_id as UUID, model.numero);
}

export function toRoundModel(round: Round, createdAt: Date): RoundModel {
    return {
        id: round.id,
        torneo_id: round.tournamentId,
        numero: round.number,
        created_at: createdAt,
    };
}
