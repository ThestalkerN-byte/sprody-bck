import { type MatchdayView, type MatchItem } from '../application/tournaments/list-matches.js';
import { type ScheduledMatch } from '../application/tournaments/match-views.js';
import { type TeamRef } from '../domain/match/fixture.js';

export interface PublicTeam {
  id: string;
  nombre: string;
}

export interface PublicMatch {
  id: string;
  jornada: number;
  fecha: string | null;
  estado: 'pendiente' | 'jugado';
  local: PublicTeam;
  visitante: PublicTeam;
  marcadorLocal: number | null;
  marcadorVisitante: number | null;
  cierrePronosticos: string | null;
}

export function toPublicTeam(team: TeamRef): PublicTeam {
  return { id: team.id, nombre: team.name };
}

export function toPublicMatch(match: ScheduledMatch): PublicMatch {
  return {
    id: match.id,
    jornada: match.round,
    fecha: match.date ? match.date.toISOString() : null,
    estado: match.status,
    local: toPublicTeam(match.home),
    visitante: toPublicTeam(match.away),
    marcadorLocal: match.homeScore,
    marcadorVisitante: match.awayScore,
    cierrePronosticos: match.predictionsCloseAt ? match.predictionsCloseAt.toISOString() : null,
  };
}

function toPublicMatchItem(item: MatchItem): PublicMatch & { pronosticosAbiertos: boolean } {
  return { ...toPublicMatch(item), pronosticosAbiertos: item.predictionsOpen };
}

export function toMatchday(view: MatchdayView) {
  return {
    data: view.matches.map(toPublicMatchItem),
    meta: {
      jornada: view.round,
      totalJornadas: view.rounds.length,
      jornadas: view.rounds.map((r) => ({
        numero: r.number,
        partidos: r.matches,
        pendientes: r.pending,
      })),
    },
  };
}
