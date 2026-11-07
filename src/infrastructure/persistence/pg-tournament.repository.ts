import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { Tournament } from '../../domain/tournament/tournament.js';
import {
  toTournament,
  type TournamentModel,
} from '../../domain/tournament/tournament.model.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { ConnectionManager } from '../database/connectionManager.js';

@Injectable()
export class PgTournamentRepository extends TournamentRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async findById(id: UUID): Promise<Tournament | null> {
    return this.findOne('id', id);
  }

  async findByInvitationToken(token: string): Promise<Tournament | null> {
    return this.findOne('token_invitacion', token);
  }

  async setInvitationToken(tournamentId: UUID, token: string): Promise<void> {
    await this.db.query('UPDATE torneos SET token_invitacion = $2 WHERE id = $1', [
      tournamentId,
      token,
    ]);
  }

  private async findOne(column: 'id' | 'token_invitacion', value: string) {
    const result = await this.db.query<TournamentModel>(
      `SELECT id, organizador_id, deporte_id, plantilla_id, nombre, cantidad_rondas,
              formato, visibilidad, ciudad, complejo, fecha_limite_pronosticos,
              criterio_desempate, puestos_con_premio, token_invitacion,
              created_at, updated_at
       FROM torneos WHERE ${column} = $1`,
      [value],
    );
    return result.rows[0] ? toTournament(result.rows[0]) : null;
  }
}
