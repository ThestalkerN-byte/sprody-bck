import { UUID } from "crypto";
import { type JoinRequestStatus } from "./iTournamentJoinRequest.js";
import { TournamentJoinRequest } from "./tournamentJoinRequest.js";

export interface TournamentJoinRequestModel {
    id: string;
    torneo_id: string;
    usuario_id: string;
    estado: string;
    solicitada_en: Date;
    resuelta_en: Date | null;
    resuelta_por: string | null;
}

export function toTournamentJoinRequest(
    model: TournamentJoinRequestModel,
): TournamentJoinRequest {
    return new TournamentJoinRequest(
        model.id as UUID,
        model.torneo_id as UUID,
        model.usuario_id as UUID,
        model.estado as JoinRequestStatus,
        model.solicitada_en,
        model.resuelta_en,
        (model.resuelta_por as UUID | null) ?? null,
    );
}

export function toTournamentJoinRequestModel(
    request: TournamentJoinRequest,
): TournamentJoinRequestModel {
    return {
        id: request.id,
        torneo_id: request.tournamentId,
        usuario_id: request.userId,
        estado: request.status,
        solicitada_en: request.requestedAt,
        resuelta_en: request.resolvedAt,
        resuelta_por: request.resolvedBy,
    };
}
