import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { Tournament } from '../../domain/tournament/tournament.js';
import {
  toTournament,
  type TournamentModel,
} from '../../domain/tournament/tournament.model.js';
import {
  TournamentRepository,
  type TournamentUpdateSnapshot,
  type TournamentUsage,
} from '../../domain/tournament-join-request/tournament.repository.js';
import {
  CONCURRENT_EDIT_MESSAGE,
  PRIZE_LOCKED_MESSAGE,
  TournamentAlreadyFinishedError,
  TournamentFinishedError,
  TournamentHasPendingMatchesError,
  TournamentLockedError,
  TournamentNotFoundError,
} from '../../application/tournaments/errors.js';
import { TEMPLATE_LOCKED_MESSAGE } from '../../application/tournaments/template-check.js';
import { recalcPlaces } from './standings-writer.js';
import { lockTournament } from './tournament-lock.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { containsPattern } from './sql-like.js';
import {
  offsetOf,
  type Page,
  type PageRequest,
} from '../../domain/shared/pagination.js';
import {
  type TournamentCard,
  type TournamentSearchCriteria,
} from '../../domain/tournament/tournament-search.js';

/**
 * Listado en una sola consulta (literal, sin interpolar): la página y el total con
 * `count(*) OVER()`. Parámetros: $1 deporte, $2 visibilidad, $3 patrón ILIKE ya escapado,
 * $4 usuario miembro (filtra), $5 usuario que mira (solo calcula `es_miembro`),
 * $6 LIMIT, $7 OFFSET, $8 patrón ILIKE de ciudad (un privado reducido no la muestra, así que
 * solo matchea públicos o torneos de los que $5 es miembro). Un parámetro null no filtra. Nunca selecciona token_invitacion.
 * `plantilla_personalizada` dice si la plantilla es de un organizador: ListTournaments oculta
 * ese id a quien no es el dueño ni SADMIN (d25).
 */
const SEARCH_SQL = `
  SELECT t.id, t.organizador_id, t.deporte_id, t.plantilla_id, t.nombre, t.descripcion,
         t.cantidad_rondas, t.formato, t.visibilidad, t.ciudad, t.complejo,
         t.fecha_limite_pronosticos, t.criterio_desempate, t.puestos_con_premio, t.estado,
         t.costo_inscripcion, t.alias_transferencia,
         d.nombre AS deporte_nombre,
         EXISTS (SELECT 1 FROM plantillas_puntuacion pp
                 WHERE pp.id = t.plantilla_id AND pp.organizador_id IS NOT NULL) AS plantilla_personalizada,
         (SELECT count(*) FROM torneo_participantes p WHERE p.torneo_id = t.id) AS cantidad_participantes,
         ($5::uuid IS NOT NULL AND (
            t.organizador_id = $5
            OR EXISTS (SELECT 1 FROM torneo_supervisores s WHERE s.torneo_id = t.id AND s.usuario_id = $5)
            OR EXISTS (SELECT 1 FROM torneo_participantes p WHERE p.torneo_id = t.id AND p.usuario_id = $5)
         )) AS es_miembro,
         count(*) OVER() AS total
  FROM torneos t
  JOIN deportes d ON d.id = t.deporte_id
  WHERE ($1::uuid IS NULL OR t.deporte_id = $1)
    AND ($2::text IS NULL OR t.visibilidad = $2)
    AND ($3::text IS NULL OR t.nombre ILIKE $3 ESCAPE '\\' OR t.descripcion ILIKE $3 ESCAPE '\\')
    AND ($4::uuid IS NULL
         OR t.organizador_id = $4
         OR EXISTS (SELECT 1 FROM torneo_supervisores s WHERE s.torneo_id = t.id AND s.usuario_id = $4)
         OR EXISTS (SELECT 1 FROM torneo_participantes p WHERE p.torneo_id = t.id AND p.usuario_id = $4))
    AND ($8::text IS NULL OR (t.ciudad ILIKE $8 ESCAPE '\\' AND (
         t.visibilidad = 'publico'
         OR t.organizador_id = $5
         OR EXISTS (SELECT 1 FROM torneo_supervisores s WHERE s.torneo_id = t.id AND s.usuario_id = $5)
         OR EXISTS (SELECT 1 FROM torneo_participantes p WHERE p.torneo_id = t.id AND p.usuario_id = $5))))
  ORDER BY t.created_at DESC, t.id DESC
  LIMIT $6 OFFSET $7`;

const SELECT_BY_ID = `
  SELECT id, organizador_id, deporte_id, plantilla_id, nombre, cantidad_rondas,
         formato, visibilidad, ciudad, complejo, fecha_limite_pronosticos,
         criterio_desempate, puestos_con_premio, token_invitacion, descripcion, estado,
         costo_inscripcion, alias_transferencia, created_at, updated_at
  FROM torneos WHERE id = $1`;

const SELECT_BY_INVITATION_TOKEN = `
  SELECT id, organizador_id, deporte_id, plantilla_id, nombre, cantidad_rondas,
         formato, visibilidad, ciudad, complejo, fecha_limite_pronosticos,
         criterio_desempate, puestos_con_premio, token_invitacion, descripcion, estado,
         costo_inscripcion, alias_transferencia, created_at, updated_at
  FROM torneos WHERE token_invitacion = $1`;

export { containsPattern };

interface CardRow {
  id: UUID;
  organizador_id: UUID;
  deporte_id: UUID;
  plantilla_id: UUID | null;
  nombre: string;
  descripcion: string | null;
  cantidad_rondas: number;
  formato: TournamentCard['format'];
  visibilidad: TournamentCard['visibility'];
  ciudad: string | null;
  complejo: string | null;
  fecha_limite_pronosticos: Date | null;
  criterio_desempate: TournamentCard['tieBreakCriterion'];
  puestos_con_premio: number;
  estado: TournamentCard['status'];
  costo_inscripcion: number | null;
  alias_transferencia: string | null;
  deporte_nombre: string;
  plantilla_personalizada: boolean;
  cantidad_participantes: number | string;
  es_miembro: boolean;
  total: number | string;
}

function toCard(row: CardRow): TournamentCard {
  return {
    id: row.id,
    organizerId: row.organizador_id,
    sportId: row.deporte_id,
    templateId: row.plantilla_id,
    templateIsCustom: row.plantilla_personalizada === true,
    name: row.nombre,
    description: row.descripcion,
    roundCount: Number(row.cantidad_rondas),
    format: row.formato,
    visibility: row.visibilidad,
    city: row.ciudad,
    venue: row.complejo,
    predictionDeadline: row.fecha_limite_pronosticos,
    tieBreakCriterion: row.criterio_desempate,
    prizePlaces: Number(row.puestos_con_premio),
    status: row.estado,
    entryFee: (row.costo_inscripcion ?? null) === null ? null : Number(row.costo_inscripcion),
    transferAlias: row.alias_transferencia ?? null,
    sportName: row.deporte_nombre,
    participantCount: Number(row.cantidad_participantes),
    viewerIsMember: row.es_miembro === true,
  };
}

@Injectable()
export class PgTournamentRepository extends TournamentRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async findById(id: UUID): Promise<Tournament | null> {
    return this.findOne(SELECT_BY_ID, id);
  }

  async findByInvitationToken(token: string): Promise<Tournament | null> {
    return this.findOne(SELECT_BY_INVITATION_TOKEN, token);
  }

  /** Bajo el lock del torneo: lockTournament rechaza un torneo finalizado. */
  async setInvitationToken(tournamentId: UUID, token: string): Promise<void> {
    await this.db.withTransaction(async (client) => {
      if (!(await lockTournament(client, tournamentId))) throw new TournamentNotFoundError();
      await client.query('UPDATE torneos SET token_invitacion = $2 WHERE id = $1', [
        tournamentId,
        token,
      ]);
    });
  }

  // El torneo se está creando en esta transacción: no hay otra escritura con la que competir ni
  // estado finalizado posible, así que no necesita lockTournament.
  /* oxlint-disable sprody/tournament-write-requires-lock */
  async create(t: Tournament): Promise<void> {
    await this.db.withTransaction(async (client) => {
      await client.query(
        `INSERT INTO torneos (id, organizador_id, deporte_id, plantilla_id, nombre, cantidad_rondas,
                              formato, visibilidad, ciudad, complejo, fecha_limite_pronosticos,
                              criterio_desempate, puestos_con_premio, token_invitacion, descripcion,
                              costo_inscripcion, alias_transferencia)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
        [
          t.id,
          t.organizerId,
          t.sportId,
          t.templateId,
          t.name,
          t.roundCount,
          t.format,
          t.visibility,
          t.city,
          t.venue,
          t.predictionDeadline,
          t.tieBreakCriterion,
          t.prizePlaces,
          t.invitationToken,
          t.description,
          t.entryFee,
          t.transferAlias,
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

  /* oxlint-enable sprody/tournament-write-requires-lock */

  async update(
    t: Tournament,
    rounds: { from: number; to: number } | null,
    options: { templateChanged?: boolean; before?: TournamentUpdateSnapshot } = {},
  ): Promise<void> {
    await this.db.withTransaction(async (client) => {
      // FOR UPDATE choca con el FOR NO KEY UPDATE de lockTournament: la carga de resultados en
      // paralelo espera (o hace esperar) a esta edición.
      const current = await client.query<{
        puestos_con_premio: number;
        estado: string;
        plantilla_id: UUID | null;
        visibilidad: Tournament['visibility'];
        token_invitacion: string | null;
        costo_inscripcion: number | null;
        alias_transferencia: string | null;
      }>(
        `SELECT puestos_con_premio, estado, plantilla_id, visibilidad, token_invitacion,
                costo_inscripcion, alias_transferencia
         FROM torneos WHERE id = $1 FOR UPDATE`,
        [t.id],
      );
      // Un torneo finalizado es definitivo; se revalida bajo el lock.
      if (current.rows[0]?.estado === 'finalizado') throw new TournamentFinishedError();
      // `t` sale de una lectura previa al lock y el UPDATE escribe la fila entera: si un PATCH en
      // paralelo cambió visibilidad, costo o alias, escribir `t` lo pisaría (por ejemplo, volvería
      // a privado y con alias un torneo recién pasado a público). Se responde 409.
      const stored = current.rows[0];
      const before = options.before;
      if (
        before &&
        stored &&
        (stored.visibilidad !== before.visibility ||
          (stored.costo_inscripcion ?? null) !== before.entryFee ||
          (stored.alias_transferencia ?? null) !== before.transferAlias)
      ) {
        throw new TournamentLockedError(CONCURRENT_EDIT_MESSAGE);
      }
      // El PATCH nunca genera el token: si no cambia la visibilidad, vale el de la base (un link
      // regenerado en paralelo no se reemplaza por el viejo, que ya se había invalidado).
      const invitationToken =
        before && stored && t.visibility === before.visibility
          ? stored.token_invitacion
          : t.invitationToken;
      const prizeChanged =
        current.rows[0] !== undefined &&
        Number(current.rows[0].puestos_con_premio) !== t.prizePlaces;
      if (prizeChanged) {
        // Revalida bajo el lock: un resultado cargado en paralelo no debe dejar premios inconsistentes.
        const played = await client.query(
          `SELECT 1 FROM partidos p JOIN rondas r ON r.id = p.ronda_id
           WHERE r.torneo_id = $1 AND p.estado = 'jugado' LIMIT 1`,
          [t.id],
        );
        if (played.rows.length > 0) {
          throw new TournamentLockedError(PRIZE_LOCKED_MESSAGE);
        }
      }
      // `t` se armó con una lectura previa al lock: un PATCH en paralelo pudo cambiar la plantilla.
      // Si este PATCH no la cambia, se conserva la que está en la base (si no, se volvería a la
      // vieja con las reglas copiadas de la nueva). Si la cambia a la que ya tiene, no se re-copia.
      const storedTemplateId = current.rows[0]?.plantilla_id ?? null;
      const templateId = options.templateChanged ? t.templateId : storedTemplateId;
      const templateChanged = options.templateChanged === true && templateId !== storedTemplateId;
      if (templateChanged) {
        // D18: revalida bajo el lock; un resultado cargado en paralelo ya puntuó con las reglas viejas.
        const played = await client.query(
          `SELECT 1 FROM partidos p JOIN rondas r ON r.id = p.ronda_id
           WHERE r.torneo_id = $1 AND p.estado = 'jugado' LIMIT 1`,
          [t.id],
        );
        if (played.rows.length > 0) throw new TournamentLockedError(TEMPLATE_LOCKED_MESSAGE);
      }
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
          await client.query(
            'DELETE FROM rondas WHERE torneo_id = $1 AND numero > $2',
            [t.id, rounds.to],
          );
        }
      }
      await client.query(
        `UPDATE torneos
         SET deporte_id = $2, nombre = $3, cantidad_rondas = $4, formato = $5, visibilidad = $6,
             ciudad = $7, complejo = $8, fecha_limite_pronosticos = $9, criterio_desempate = $10,
             puestos_con_premio = $11, token_invitacion = $12, descripcion = $13, plantilla_id = $14,
             costo_inscripcion = $15, alias_transferencia = $16, updated_at = now()
         WHERE id = $1`,
        [
          t.id,
          t.sportId,
          t.name,
          t.roundCount,
          t.format,
          t.visibility,
          t.city,
          t.venue,
          t.predictionDeadline,
          t.tieBreakCriterion,
          t.prizePlaces,
          invitationToken,
          t.description,
          templateId,
          t.entryFee,
          t.transferAlias,
        ],
      );
      if (templateChanged) {
        // Las reglas del torneo son una copia: se reemplazan por las de la plantilla nueva.
        await client.query('DELETE FROM torneo_reglas_puntuacion WHERE torneo_id = $1', [t.id]);
        if (templateId) {
          await client.query(
            `INSERT INTO torneo_reglas_puntuacion (torneo_id, codigo, puntos)
             SELECT $1, codigo, puntos FROM reglas_puntuacion WHERE plantilla_id = $2`,
            [t.id, templateId],
          );
        }
      }
      if (rounds && rounds.to > rounds.from) {
        await client.query(
          `INSERT INTO rondas (torneo_id, numero) SELECT $1, generate_series($2::int + 1, $3::int)`,
          [t.id, rounds.from, rounds.to],
        );
      }
      if (prizeChanged) await recalcPlaces(client, t.id);
    });
  }

  async finish(tournamentId: UUID, resolverId: UUID): Promise<void> {
    await this.db.withTransaction(async (client) => {
      const current = await client.query<{ estado: string }>(
        'SELECT estado FROM torneos WHERE id = $1 FOR NO KEY UPDATE',
        [tournamentId],
      );
      const row = current.rows[0];
      if (!row) throw new TournamentNotFoundError();
      if (row.estado === 'finalizado') throw new TournamentAlreadyFinishedError();
      const pending = await client.query(
        `SELECT 1 FROM partidos p JOIN rondas r ON r.id = p.ronda_id
         WHERE r.torneo_id = $1 AND p.estado = 'pendiente' LIMIT 1`,
        [tournamentId],
      );
      if (pending.rows.length > 0) throw new TournamentHasPendingMatchesError();
      await client.query(
        `UPDATE torneos SET estado = 'finalizado', updated_at = now() WHERE id = $1`,
        [tournamentId],
      );
      // Las solicitudes pendientes no podrían resolverse nunca: quedan rechazadas.
      await client.query(
        `UPDATE torneo_solicitudes SET estado = 'rechazada', resuelta_en = now(), resuelta_por = $2
         WHERE torneo_id = $1 AND estado = 'pendiente'`,
        [tournamentId, resolverId],
      );
    });
  }

  async usage(tournamentId: UUID): Promise<TournamentUsage> {
    const result = await this.db.query<TournamentUsage>(
      `SELECT EXISTS (SELECT 1 FROM torneo_participantes WHERE torneo_id = $1) AS participants,
              EXISTS (SELECT 1 FROM torneo_equipos WHERE torneo_id = $1) AS teams,
              EXISTS (SELECT 1 FROM partidos p JOIN rondas r ON r.id = p.ronda_id
                      WHERE r.torneo_id = $1) AS matches,
              EXISTS (SELECT 1 FROM partidos p JOIN rondas r ON r.id = p.ronda_id
                      WHERE r.torneo_id = $1 AND p.estado = 'jugado') AS "playedMatches"`,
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
      criteria.viewerUserId ?? null,
    ];
    const city = criteria.city ? containsPattern(criteria.city) : null;
    const result = await this.db.query<CardRow>(SEARCH_SQL, [
      ...filters,
      request.limit,
      offsetOf(request),
      city,
    ]);
    let total = Number(result.rows[0]?.total ?? 0);
    if (result.rows.length === 0 && request.page > 1) {
      // Página fuera de rango: count(*) OVER() no devuelve filas; se pide la primera fila
      // con los mismos filtros solo para conocer el total real.
      const first = await this.db.query<CardRow>(SEARCH_SQL, [
        ...filters,
        1,
        0,
        city,
      ]);
      total = Number(first.rows[0]?.total ?? 0);
    }
    return {
      items: result.rows.map(toCard),
      total,
      page: request.page,
      limit: request.limit,
    };
  }

  /** `sql` es una de las constantes SELECT_BY_*: nunca un texto armado con datos del usuario. */
  private async findOne(
    sql: typeof SELECT_BY_ID | typeof SELECT_BY_INVITATION_TOKEN,
    value: string,
  ) {
    const result = await this.db.query<TournamentModel>(sql, [value]);
    return result.rows[0] ? toTournament(result.rows[0]) : null;
  }
}
