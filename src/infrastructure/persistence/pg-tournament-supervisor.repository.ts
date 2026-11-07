import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { ConnectionManager } from '../database/connectionManager.js';

@Injectable()
export class PgTournamentSupervisorRepository extends TournamentSupervisorRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async isSupervisorOf(tournamentId: UUID, userId: UUID): Promise<boolean> {
    const result = await this.db.query(
      `SELECT 1 FROM torneo_supervisores WHERE torneo_id = $1 AND usuario_id = $2`,
      [tournamentId, userId],
    );
    return result.rows.length > 0;
  }
}
