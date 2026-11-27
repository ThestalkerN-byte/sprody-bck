import { randomUUID, type UUID } from 'crypto';
import pg from 'pg';

/**
 * Base de datos de prueba para los *.pg-spec.ts. Requiere TEST_DATABASE_URL apuntando a una
 * base con database/schema.sql cargado. A diferencia de posiciones.pg-spec.ts, acá se usan
 * transacciones reales (los repositorios abren las suyas y hay pruebas de concurrencia), así que
 * los datos se crean con ids únicos y se borran en `cleanup()`.
 */
export class PgTestDb {
  readonly pool: pg.Pool;
  private readonly tournaments: UUID[] = [];
  private readonly users: UUID[] = [];
  private readonly teams: UUID[] = [];
  private readonly sports: UUID[] = [];

  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 10 });
  }

  /** Adaptador con la misma interfaz que ConnectionManager (query + withTransaction). */
  get db() {
    const pool = this.pool;
    return {
      query: (sql: string, params?: unknown[]) => pool.query(sql, params),
      async withTransaction<T>(op: (client: pg.PoolClient) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const result = await op(client);
          await client.query('COMMIT');
          return result;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      },
    };
  }

  async user(nombre: string, apellido: string, ...roles: string[]): Promise<UUID> {
    const { rows } = await this.pool.query<{ id: UUID }>(
      `INSERT INTO usuarios (email, password_hash, nombre, apellido)
       VALUES ($1, 'x', $2, $3) RETURNING id`,
      [`${randomUUID()}@test.local`, nombre, apellido],
    );
    const id = rows[0].id;
    this.users.push(id);
    for (const rol of roles) {
      await this.pool.query(
        `INSERT INTO usuario_roles (usuario_id, rol_id) SELECT $1, id FROM roles WHERE nombre = $2`,
        [id, rol],
      );
    }
    return id;
  }

  /** Deporte propio del test (nombre único); se borra en `cleanup()` junto con sus plantillas. */
  async sport(nombre = `Deporte ${randomUUID()}`, activo = true): Promise<UUID> {
    const { rows } = await this.pool.query<{ id: UUID }>(
      `INSERT INTO deportes (nombre, tipo_marcador, activo) VALUES ($1, 'goles', $2) RETURNING id`,
      [nombre, activo],
    );
    this.sports.push(rows[0].id);
    return rows[0].id;
  }

  /** Registra un torneo creado por otro camino (p. ej. un caso de uso) para borrarlo en `cleanup()`. */
  trackTournament(id: UUID): void {
    this.tournaments.push(id);
  }

  /** Torneo con `rounds` rondas y reglas exacto/ganador. */
  async tournament(
    organizer: UUID,
    opts: { rounds?: number; exact?: number; winner?: number; prizePlaces?: number; deadline?: Date | null } = {},
  ): Promise<UUID> {
    const { rows: dep } = await this.pool.query<{ id: UUID }>(
      `INSERT INTO deportes (nombre, tipo_marcador) VALUES ($1, 'goles') RETURNING id`,
      [`Futbol ${randomUUID()}`],
    );
    this.sports.push(dep[0].id);
    const id = randomUUID() as UUID;
    const rounds = opts.rounds ?? 3;
    await this.pool.query(
      `INSERT INTO torneos (id, organizador_id, deporte_id, nombre, cantidad_rondas, formato, visibilidad,
                            puestos_con_premio, fecha_limite_pronosticos)
       VALUES ($1, $2, $3, 'Torneo test', $4, 'liga', 'publico', $5, $6)`,
      [id, organizer, dep[0].id, rounds, opts.prizePlaces ?? 0, opts.deadline ?? null],
    );
    this.tournaments.push(id);
    await this.pool.query(
      `INSERT INTO torneo_reglas_puntuacion (torneo_id, codigo, puntos)
       VALUES ($1, 'resultado_exacto', $2), ($1, 'acierto_ganador', $3)`,
      [id, opts.exact ?? 3, opts.winner ?? 1],
    );
    await this.pool.query(
      `INSERT INTO rondas (torneo_id, numero) SELECT $1, generate_series(1, $2::int)`,
      [id, rounds],
    );
    return id;
  }

  /**
   * "Arranca" un partido sin fecha: le pone fecha = ahora - 1 s (hora de la base). Un partido sin
   * fecha no admite resultado mientras los pronósticos siguen abiertos, así que los tests que
   * cargan resultados sobre partidos sin fecha lo llaman antes.
   */
  async kickoff(matchId: UUID): Promise<void> {
    await this.pool.query(
      `UPDATE partidos SET fecha = now() - interval '1 second'
       WHERE id = $1 AND fecha IS NULL AND estado = 'pendiente'`,
      [matchId],
    );
  }

  trackTeamsOf(tournamentId: UUID): Promise<void> {
    return this.pool
      .query<{ equipo_id: UUID }>('SELECT equipo_id FROM torneo_equipos WHERE torneo_id = $1', [
        tournamentId,
      ])
      .then((r) => {
        this.teams.push(...r.rows.map((x) => x.equipo_id));
      });
  }

  async cleanup(): Promise<void> {
    for (const t of this.tournaments) await this.trackTeamsOf(t);
    // Primero los partidos: torneo_equipos -> partidos es RESTRICT y el CASCADE del torneo no
    // garantiza el orden (borrar un torneo con partidos falla igual en producción).
    await this.pool.query(
      `DELETE FROM partidos p USING rondas r WHERE r.id = p.ronda_id AND r.torneo_id = ANY($1::uuid[])`,
      [this.tournaments],
    );
    await this.pool.query('DELETE FROM torneos WHERE id = ANY($1::uuid[])', [this.tournaments]);
    await this.pool.query(
      `DELETE FROM equipos e WHERE e.id = ANY($1::uuid[])
       AND NOT EXISTS (SELECT 1 FROM torneo_equipos te WHERE te.equipo_id = e.id)`,
      [this.teams],
    );
    // plantillas_puntuacion -> deportes y -> usuarios son RESTRICT: primero las plantillas.
    await this.pool.query(
      `DELETE FROM plantillas_puntuacion
       WHERE deporte_id = ANY($1::uuid[]) OR organizador_id = ANY($2::uuid[])`,
      [this.sports, this.users],
    );
    await this.pool.query('DELETE FROM usuarios WHERE id = ANY($1::uuid[])', [this.users]);
    await this.pool.query('DELETE FROM deportes WHERE id = ANY($1::uuid[])', [this.sports]);
    await this.pool.end();
  }
}

/** Envuelve RecordMatchResult para que cada carga "arranque" antes el partido (ver kickoff). */
export function withKickoff<A, S, R>(
  pg: PgTestDb,
  record: { execute(actor: A, tournamentId: UUID, matchId: UUID, score: S): Promise<R> },
) {
  return {
    async execute(actor: A, tournamentId: UUID, matchId: UUID, score: S): Promise<R> {
      await pg.kickoff(matchId);
      return record.execute(actor, tournamentId, matchId, score);
    },
  };
}
