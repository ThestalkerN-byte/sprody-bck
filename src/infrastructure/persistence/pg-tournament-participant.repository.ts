import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { TournamentParticipant } from '../../domain/tournament-participant/tournamentParticipant.js';
import { toTournamentParticipantModel } from '../../domain/tournament-participant/tournamentParticipant.model.js';
import {
  TournamentParticipantRepository,
  type RemoveParticipantOptions,
} from '../../domain/tournament-join-request/tournament-participant.repository.js';
import {
  CannotLeaveStartedTournamentError,
  ParticipantExpelledError,
  TournamentNotFoundError,
} from '../../application/tournaments/errors.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { recalcPlaces, syncParticipantStanding } from './standings-writer.js';
import { lockTournament, type Queryable } from './tournament-lock.js';

/** Lanza ParticipantExpelledError si el usuario fue expulsado del torneo. Llamar bajo lockTournament. */
export async function assertNotExpelled(
  client: Queryable,
  tournamentId: string,
  userId: string,
): Promise<void> {
  const expelled = await client.query(
    'SELECT 1 FROM torneo_expulsiones WHERE torneo_id = $1 AND usuario_id = $2',
    [tournamentId, userId],
  );
  if (expelled.rows.length > 0) throw new ParticipantExpelledError();
}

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

  /** Alta + su fila en `posiciones` y recálculo de puestos, en una transacción con el torneo bloqueado. */
  async add(participant: TournamentParticipant): Promise<void> {
    const row = toTournamentParticipantModel(participant);
    await this.db.withTransaction(async (client) => {
      if (!(await lockTournament(client, row.torneo_id))) throw new TournamentNotFoundError();
      await assertNotExpelled(client, row.torneo_id, row.usuario_id);
      const inserted = await client.query(
        `INSERT INTO torneo_participantes (torneo_id, usuario_id, fecha_alta)
         VALUES ($1, $2, $3)
         ON CONFLICT (torneo_id, usuario_id) DO NOTHING
         RETURNING usuario_id`,
        [row.torneo_id, row.usuario_id, row.fecha_alta],
      );
      if (inserted.rows.length > 0) {
        await syncParticipantStanding(client, row.torneo_id, row.usuario_id);
      }
    });
  }

  /**
   * Baja en una transacción con el torneo bloqueado (primer lock; lockTournament rechaza un
   * torneo finalizado). El trigger `fn_borrar_posicion_al_salir` borra su fila de `posiciones`;
   * acá se recalculan puesto y premio de los demás. Los pronósticos se conservan. Con
   * `expelledBy` la baja queda registrada en `torneo_expulsiones` (no puede volver a unirse).
   */
  async remove(
    tournamentId: UUID,
    userId: UUID,
    options: RemoveParticipantOptions,
  ): Promise<boolean> {
    return this.db.withTransaction(async (client) => {
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      if (options.onlyBeforeFirstPlayedMatch) {
        const played = await client.query(
          `SELECT 1 FROM partidos p JOIN rondas r ON r.id = p.ronda_id
           WHERE r.torneo_id = $1 AND p.estado = 'jugado' LIMIT 1`,
          [tournamentId],
        );
        if (played.rows.length > 0) throw new CannotLeaveStartedTournamentError();
      }
      const deleted = await client.query(
        `DELETE FROM torneo_participantes WHERE torneo_id = $1 AND usuario_id = $2
         RETURNING usuario_id`,
        [tournamentId, userId],
      );
      if (deleted.rows.length === 0) return false;
      if (options.expelledBy) {
        await client.query(
          `INSERT INTO torneo_expulsiones (torneo_id, usuario_id, expulsado_por)
           VALUES ($1, $2, $3)
           ON CONFLICT (torneo_id, usuario_id) DO NOTHING`,
          [tournamentId, userId, options.expelledBy],
        );
      }
      await recalcPlaces(client, tournamentId);
      return true;
    });
  }
}
