import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import {
  AlreadySupervisorError,
  TournamentNotFoundError,
} from '../../application/tournaments/errors.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { type SupervisorSummary } from '../../domain/tournament-supervisor/supervisorSummary.js';
import { TournamentSupervisor } from '../../domain/tournament-supervisor/tournamentSupervisor.js';
import {
  toTournamentSupervisor,
  toTournamentSupervisorModel,
  type TournamentSupervisorModel,
} from '../../domain/tournament-supervisor/tournamentSupervisor.model.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { isUniqueViolation } from './pg-errors.js';
import { lockTournament } from './tournament-lock.js';

interface SupervisorSummaryRow {
  usuario_id: string;
  email: string;
  nombre: string;
  apellido: string | null;
  asignado_en: Date;
}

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

  async findByUserId(userId: UUID): Promise<TournamentSupervisor | null> {
    const result = await this.db.query<TournamentSupervisorModel>(
      `SELECT torneo_id, usuario_id, asignado_en FROM torneo_supervisores WHERE usuario_id = $1`,
      [userId],
    );
    return result.rows[0] ? toTournamentSupervisor(result.rows[0]) : null;
  }

  async add(supervisor: TournamentSupervisor): Promise<void> {
    const row = toTournamentSupervisorModel(supervisor);
    try {
      await this.db.withTransaction(async (client) => {
        // Primero el lock del torneo (rechaza un torneo finalizado), después el rol: el trigger
        // fn_validar_supervisor lo exige al insertar la asignación.
        if (!(await lockTournament(client, row.torneo_id))) throw new TournamentNotFoundError();
        // El rol: el trigger fn_validar_supervisor lo exige al insertar la asignación.
        await client.query(
          `INSERT INTO usuario_roles (usuario_id, rol_id)
           SELECT $1, id FROM roles WHERE nombre = 'SUPERVISOR'
           ON CONFLICT DO NOTHING`,
          [row.usuario_id],
        );
        await client.query(
          `INSERT INTO torneo_supervisores (torneo_id, usuario_id, asignado_en)
           VALUES ($1, $2, $3)`,
          [row.torneo_id, row.usuario_id, row.asignado_en],
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AlreadySupervisorError();
      }
      throw error;
    }
  }

  /** Bajo el lock del torneo: lockTournament rechaza un torneo finalizado. */
  async remove(tournamentId: UUID, userId: UUID): Promise<boolean> {
    return this.db.withTransaction(async (client) => {
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      const result = await client.query(
        `DELETE FROM torneo_supervisores WHERE torneo_id = $1 AND usuario_id = $2`,
        [tournamentId, userId],
      );
      return (result.rowCount ?? 0) > 0;
    });
  }

  async listByTournament(tournamentId: UUID): Promise<SupervisorSummary[]> {
    const result = await this.db.query<SupervisorSummaryRow>(
      `SELECT s.usuario_id, u.email, u.nombre, u.apellido, s.asignado_en
       FROM torneo_supervisores s
       JOIN usuarios u ON u.id = s.usuario_id
       WHERE s.torneo_id = $1
       ORDER BY s.asignado_en ASC`,
      [tournamentId],
    );
    return result.rows.map((row) => ({
      userId: row.usuario_id as UUID,
      email: row.email,
      name: row.nombre,
      lastName: row.apellido,
      assignedAt: row.asignado_en,
    }));
  }
}
