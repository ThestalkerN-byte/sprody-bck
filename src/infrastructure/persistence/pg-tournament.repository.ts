import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { Tournament } from '../../domain/tournament/tournament.js';
import {
  toTournament,
  type TournamentModel,
} from '../../domain/tournament/tournament.model.js';
import {
  TournamentRepository,
  type TournamentUsage,
} from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentLockedError } from '../../application/tournaments/errors.js';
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

  async create(t: Tournament): Promise<void> {
    await this.db.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO torneos (id, organizador_id, deporte_id, plantilla_id, nombre, cantidad_rondas,
                              formato, visibilidad, ciudad, complejo, fecha_limite_pronosticos,
                              criterio_desempate, puestos_con_premio, token_invitacion)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          t.id, t.organizerId, t.sportId, t.templateId, t.name, t.roundCount, t.format,
          t.visibility, t.city, t.venue, t.predictionDeadline, t.tieBreakCriterion,
          t.prizePlaces, t.invitationToken,
        ],
      );
      if (t.templateId) {
        await client.query(
          `INSERT INTO torneo_reglas_puntuacion (torneo_id, codigo, puntos)
           SELECT $1, codigo, puntos FROM reglas_puntuacion WHERE plantilla_id = $2`,
          [t.id, t.templateId],
        );
      }
      await client.query(
        `INSERT INTO rondas (torneo_id, numero) SELECT $1, generate_series(1, $2::int)`,
        [t.id, t.roundCount],
      );
    });
  }

  async update(t: Tournament, rounds: { from: number; to: number } | null): Promise<void> {
    await this.db.withTransaction(async (client) => {
      await client.query('SELECT id FROM torneos WHERE id = $1 FOR UPDATE', [t.id]);
      if (rounds) {
        const matches = await client.query(
          `SELECT 1 FROM partidos p JOIN rondas r ON r.id = p.ronda_id
           WHERE r.torneo_id = $1 LIMIT 1`,
          [t.id],
        );
        if (matches.rows.length > 0) {
          throw new TournamentLockedError(
            'No se puede cambiar la cantidad de rondas: el torneo ya tiene partidos',
          );
        }
        if (rounds.to < rounds.from) {
          await client.query('DELETE FROM rondas WHERE torneo_id = $1 AND numero > $2', [
            t.id,
            rounds.to,
          ]);
        }
      }
      await client.query(
        `UPDATE torneos
         SET deporte_id = $2, nombre = $3, cantidad_rondas = $4, formato = $5, visibilidad = $6,
             ciudad = $7, complejo = $8, fecha_limite_pronosticos = $9, criterio_desempate = $10,
             puestos_con_premio = $11, token_invitacion = $12, updated_at = now()
         WHERE id = $1`,
        [
          t.id, t.sportId, t.name, t.roundCount, t.format, t.visibility, t.city, t.venue,
          t.predictionDeadline, t.tieBreakCriterion, t.prizePlaces, t.invitationToken,
        ],
      );
      if (rounds && rounds.to > rounds.from) {
        await client.query(
          `INSERT INTO rondas (torneo_id, numero) SELECT $1, generate_series($2::int + 1, $3::int)`,
          [t.id, rounds.from, rounds.to],
        );
      }
    });
  }

  async usage(tournamentId: UUID): Promise<TournamentUsage> {
    const result = await this.db.query<TournamentUsage>(
      `SELECT EXISTS (SELECT 1 FROM torneo_participantes WHERE torneo_id = $1) AS participants,
              EXISTS (SELECT 1 FROM torneo_equipos WHERE torneo_id = $1) AS teams,
              EXISTS (SELECT 1 FROM partidos p JOIN rondas r ON r.id = p.ronda_id
                      WHERE r.torneo_id = $1) AS matches`,
      [tournamentId],
    );
    return result.rows[0];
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
