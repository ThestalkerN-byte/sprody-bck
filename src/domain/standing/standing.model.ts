import { UUID } from "crypto";
import { Standing } from "./standing.js";

export interface StandingModel {
    id: string;
    torneo_id: string;
    usuario_id: string;
    puntos: number;
    aciertos: number;
    puesto: number | null;
    recibe_premio: boolean;
    updated_at: Date;
}

export function toStanding(model: StandingModel): Standing {
    return new Standing(
        model.id as UUID,
        model.torneo_id as UUID,
        model.usuario_id as UUID,
        model.puntos,
        model.aciertos,
        model.puesto,
        model.recibe_premio,
    );
}

export function toStandingModel(standing: Standing, updatedAt: Date): StandingModel {
    return {
        id: standing.id,
        torneo_id: standing.tournamentId,
        usuario_id: standing.userId,
        puntos: standing.points,
        aciertos: standing.exactHits,
        puesto: standing.place,
        recibe_premio: standing.receivesPrize,
        updated_at: updatedAt,
    };
}
