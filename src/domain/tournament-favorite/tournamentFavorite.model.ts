import { UUID } from "crypto";
import { TournamentFavorite } from "./tournamentFavorite.js";

export interface TournamentFavoriteModel {
    torneo_id: string;
    usuario_id: string;
    marcado_en: Date;
}

export function toTournamentFavorite(
    model: TournamentFavoriteModel,
): TournamentFavorite {
    return new TournamentFavorite(
        model.torneo_id as UUID,
        model.usuario_id as UUID,
        model.marcado_en,
    );
}

export function toTournamentFavoriteModel(
    favorite: TournamentFavorite,
): TournamentFavoriteModel {
    return {
        torneo_id: favorite.tournamentId,
        usuario_id: favorite.userId,
        marcado_en: favorite.markedAt,
    };
}
