import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { type JoinRequestStatus } from '../../domain/tournament-join-request/iTournamentJoinRequest.js';
import { JoinRequestRepository } from '../../domain/tournament-join-request/join-request.repository.js';
import { TournamentJoinRequest } from '../../domain/tournament-join-request/tournamentJoinRequest.js';
import {
  toTournamentJoinRequest,
  toTournamentJoinRequestModel,
  type TournamentJoinRequestModel,
} from '../../domain/tournament-join-request/tournamentJoinRequest.model.js';
import {
  JoinRequestAlreadyPendingError,
  TournamentNotFoundError,
} from '../../application/tournaments/errors.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { isUniqueViolation } from './pg-errors.js';
import { syncParticipantStanding } from './standings-writer.js';
import { lockTournament } from './tournament-lock.js';
import { assertNotExpelled } from './pg-tournament-participant.repository.js';

const COLUMNS = `id, torneo_id, usuario_id, estado, solicitada_en, resuelta_en, resuelta_por`;

@Injectable()
export class PgJoinRequestRepository extends JoinRequestRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  /**
   * Bajo el lock del torneo: una finalización en paralelo no puede dejar una solicitud pendiente
   * en un torneo cerrado (lockTournament lanza TournamentFinishedError), y un expulsado no puede
   * volver a pedir el ingreso (ParticipantExpelledError).
   */
  async insert(request: TournamentJoinRequest): Promise<TournamentJoinRequest> {
    const row = toTournamentJoinRequestModel(request);
    try {
      return await this.db.withTransaction(async (client) => {
        if (!(await lockTournament(client, row.torneo_id))) throw new TournamentNotFoundError();
        await assertNotExpelled(client, row.torneo_id, row.usuario_id);
        const result = await client.query<TournamentJoinRequestModel>(
          // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
          `INSERT INTO torneo_solicitudes (id, torneo_id, usuario_id, estado, solicitada_en)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING ${COLUMNS}`,
          [row.id, row.torneo_id, row.usuario_id, row.estado, row.solicitada_en],
        );
        return toTournamentJoinRequest(result.rows[0]);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new JoinRequestAlreadyPendingError();
      }
      throw error;
    }
  }

  async findById(id: UUID): Promise<TournamentJoinRequest | null> {
    const result = await this.db.query<TournamentJoinRequestModel>(
      // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
      `SELECT ${COLUMNS} FROM torneo_solicitudes WHERE id = $1`,
      [id],
    );
    return result.rows[0] ? toTournamentJoinRequest(result.rows[0]) : null;
  }

  async findPending(
    tournamentId: UUID,
    userId: UUID,
  ): Promise<TournamentJoinRequest | null> {
    const result = await this.db.query<TournamentJoinRequestModel>(
      // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
      `SELECT ${COLUMNS} FROM torneo_solicitudes
       WHERE torneo_id = $1 AND usuario_id = $2 AND estado = 'pendiente'`,
      [tournamentId, userId],
    );
    return result.rows[0] ? toTournamentJoinRequest(result.rows[0]) : null;
  }

  async listByTournament(
    tournamentId: UUID,
    status?: JoinRequestStatus,
  ): Promise<TournamentJoinRequest[]> {
    const result = await this.db.query<TournamentJoinRequestModel>(
      // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
      `SELECT ${COLUMNS} FROM torneo_solicitudes
       WHERE torneo_id = $1 AND ($2::text IS NULL OR estado = $2)
       ORDER BY solicitada_en ASC`,
      [tournamentId, status ?? null],
    );
    return result.rows.map(toTournamentJoinRequest);
  }

  async resolve(
    requestId: UUID,
    status: 'aceptada' | 'rechazada',
    resolverId: UUID,
    now: Date,
  ): Promise<TournamentJoinRequest | null> {
    return this.db.withTransaction(async (client) => {
      // El lock del torneo va primero (mismo orden que pronósticos y resultados).
      const target = await client.query<{ torneo_id: UUID; usuario_id: UUID }>(
        'SELECT torneo_id, usuario_id FROM torneo_solicitudes WHERE id = $1',
        [requestId],
      );
      if (!target.rows[0]) return null;
      if (!(await lockTournament(client, target.rows[0].torneo_id))) {
        throw new TournamentNotFoundError();
      }
      if (status === 'aceptada') {
        // Un expulsado no entra por una solicitud aceptada (sí se le puede rechazar).
        await assertNotExpelled(client, target.rows[0].torneo_id, target.rows[0].usuario_id);
      }
      const result = await client.query<TournamentJoinRequestModel>(
        // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
        `UPDATE torneo_solicitudes
         SET estado = $2, resuelta_en = $3, resuelta_por = $4
         WHERE id = $1 AND estado = 'pendiente'
         RETURNING ${COLUMNS}`,
        [requestId, status, now, resolverId],
      );
      const row = result.rows[0];
      if (!row) return null;
      if (status === 'aceptada') {
        const inserted = await client.query(
          `INSERT INTO torneo_participantes (torneo_id, usuario_id, fecha_alta)
           VALUES ($1, $2, $3)
           ON CONFLICT (torneo_id, usuario_id) DO NOTHING
           RETURNING usuario_id`,
          [row.torneo_id, row.usuario_id, now],
        );
        if (inserted.rows.length > 0) {
          await syncParticipantStanding(client, row.torneo_id, row.usuario_id);
        }
      }
      return toTournamentJoinRequest(row);
    });
  }
}
