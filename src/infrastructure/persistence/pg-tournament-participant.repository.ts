import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { TournamentParticipant } from '../../domain/tournament-participant/tournamentParticipant.js';
import { toTournamentParticipantModel } from '../../domain/tournament-participant/tournamentParticipant.model.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { ConnectionManager } from '../database/connectionManager.js';

@Injectable()
export class PgTournamentParticipantRepository extends TournamentParticipantRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async exists(tournamentId: UUID, userId: UUID): Promise<boolean> {
    const result = await this.db.query(
      `SELECT 1 FROM torneo_participantes WHERE torneo_id = $1 AND usuario_id = $2`,
      [tournamentId, userId],
    );
    return result.rows.length > 0;
  }

  async add(participant: TournamentParticipant): Promise<void> {
    const row = toTournamentParticipantModel(participant);
    await this.db.query(
      `INSERT INTO torneo_participantes (torneo_id, usuario_id, fecha_alta)
       VALUES ($1, $2, $3)
       ON CONFLICT (torneo_id, usuario_id) DO NOTHING`,
      [row.torneo_id, row.usuario_id, row.fecha_alta],
    );
  }
}
