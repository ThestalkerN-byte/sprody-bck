import { Injectable, Logger } from '@nestjs/common';
import {
  MatchDeletionAudit,
  type MatchDeletionAuditEntry,
} from '../../domain/match/match-deletion-audit.js';

/**
 * Auditoría de partidos eliminados por log estructurado (JSON en una línea, evento
 * `partido_eliminado`). Sin emails, nombres de usuarios ni marcadores pronosticados.
 */
@Injectable()
export class LogMatchDeletionAudit extends MatchDeletionAudit {
  private readonly logger = new Logger('MatchDeletionAudit');

  record(entry: MatchDeletionAuditEntry): void {
    this.logger.log(
      JSON.stringify({
        evento: 'partido_eliminado',
        torneoId: entry.tournamentId,
        partidoId: entry.matchId,
        jornada: entry.round,
        localId: entry.homeTeamId,
        visitanteId: entry.awayTeamId,
        estado: entry.status,
        fecha: entry.date ? entry.date.toISOString() : null,
        pronosticosEliminados: entry.deletedPredictions,
        posicionesActualizadas: entry.updatedStandings,
        actorId: entry.actorId,
        en: entry.at.toISOString(),
      }),
    );
  }
}
