import { UUID } from "crypto";
import { TournamentParticipant } from "./tournamentParticipant.js";

export interface TournamentParticipantModel {
    torneo_id: string;
    usuario_id: string;
    fecha_alta: Date;
}

export function toTournamentParticipant(
    model: TournamentParticipantModel,
): TournamentParticipant {
    return new TournamentParticipant(
        model.torneo_id as UUID,
        model.usuario_id as UUID,
        model.fecha_alta,
    );
}

export function toTournamentParticipantModel(
    participant: TournamentParticipant,
): TournamentParticipantModel {
    return {
        torneo_id: participant.tournamentId,
        usuario_id: participant.userId,
        fecha_alta: participant.joinedAt,
    };
}
