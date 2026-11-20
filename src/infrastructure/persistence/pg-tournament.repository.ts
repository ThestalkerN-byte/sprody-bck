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
import { offsetOf, type Page, type PageRequest } from '../../domain/shared/pagination.js';
import {
  type TournamentCard,
  type TournamentSearchCriteria,
} from '../../domain/tournament/tournament-search.js';

/**
 * Filtros comunes del listado. $1 deporte, $2 visibilidad, $3 patrón ILIKE ya escapado,
 * $4 usuario miembro. Un parámetro null no filtra.
 */
const SEARCH_WHERE = `
  WHERE ($1::uuid IS NULL OR t.deporte_id = $1)
    AND ($2::text IS NULL OR t.visibilidad = $2)
    AND ($3::text IS NULL OR t.nombre ILIKE $3 ESCAPE '\\' OR t.descripcion ILIKE $3 ESCAPE '\\')
    AND ($4::uuid IS NULL
         OR t.organizador_id = $4
         OR EXISTS (SELECT 1 FROM torneo_supervisores s WHERE s.torneo_id = t.id AND s.usuario_id = $4)
         OR EXISTS (SELECT 1 FROM torneo_participantes p WHERE p.torneo_id = t.id AND p.usuario_id = $4))`;

/** Patrón `%texto%` con `\`, `%` y `_` escapados para que se busquen literalmente. */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

type CardRow = TournamentModel & { deporte_nombre: string; cantidad_participantes: number | string };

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
                              criterio_desempate, puestos_con_premio, token_invitacion, descripcion)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          t.id, t.organizerId, t.sportId, t.templateId, t.name, t.roundCount, t.format,
          t.visibility, t.city, t.venue, t.predictionDeadline, t.tieBreakCriterion,
          t.prizePlaces, t.invitationToken, t.description,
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
             puestos_con_premio = $11, token_invitacion = $12, descripcion = $13, updated_at = now()
         WHERE id = $1`,
        [
          t.id, t.sportId, t.name, t.roundCount, t.format, t.visibility, t.city, t.venue,
          t.predictionDeadline, t.tieBreakCriterion, t.prizePlaces, t.invitationToken,
          t.description,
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

  async search(
    criteria: TournamentSearchCriteria,
    request: PageRequest,
  ): Promise<Page<TournamentCard>> {
    const filters = [
      criteria.sportId ?? null,
      criteria.visibility ?? null,
      criteria.text ? containsPattern(criteria.text) : null,
      criteria.memberUserId ?? null,
    ];
    const count = await this.db.query<{ total: string }>(
      `SELECT count(*) AS total FROM torneos t ${SEARCH_WHERE}`,
      filters,
    );
    const total = Number(count.rows[0]?.total ?? 0);
    if (total === 0) {
      return { items: [], total, page: request.page, limit: request.limit };
    }

    // Nunca se selecciona token_invitacion: la grilla no lo necesita.
    const rows = await this.db.query<CardRow>(
      `SELECT t.id, t.organizador_id, t.deporte_id, t.plantilla_id, t.nombre, t.cantidad_rondas,
              t.formato, t.visibilidad, t.ciudad, t.complejo, t.fecha_limite_pronosticos,
              t.criterio_desempate, t.puestos_con_premio, NULL AS token_invitacion, t.descripcion,
              t.created_at, t.updated_at,
              d.nombre AS deporte_nombre,
              (SELECT count(*) FROM torneo_participantes p WHERE p.torneo_id = t.id) AS cantidad_participantes
       FROM torneos t
       JOIN deportes d ON d.id = t.deporte_id
       ${SEARCH_WHERE}
       ORDER BY t.created_at DESC, t.id DESC
       LIMIT $5 OFFSET $6`,
      [...filters, request.limit, offsetOf(request)],
    );
    return {
      items: rows.rows.map((row) => ({
        tournament: toTournament(row),
        sportName: row.deporte_nombre,
        participantCount: Number(row.cantidad_participantes),
      })),
      total,
      page: request.page,
      limit: request.limit,
    };
  }

  private async findOne(column: 'id' | 'token_invitacion', value: string) {
    const result = await this.db.query<TournamentModel>(
      `SELECT id, organizador_id, deporte_id, plantilla_id, nombre, cantidad_rondas,
              formato, visibilidad, ciudad, complejo, fecha_limite_pronosticos,
              criterio_desempate, puestos_con_premio, token_invitacion, descripcion,
              created_at, updated_at
       FROM torneos WHERE ${column} = $1`,
      [value],
    );
    return result.rows[0] ? toTournament(result.rows[0]) : null;
  }
}
