import { randomUUID, type UUID } from 'crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PgMatchResultRepository } from '../src/infrastructure/persistence/pg-match-result.repository.js';
import { PgStandingRepository } from '../src/infrastructure/persistence/pg-standing.repository.js';

/**
 * Integración del ranking de posiciones contra Postgres real: los resultados se cargan con
 * PgMatchResultRepository (que escribe `posiciones`) y PgStandingRepository lee de ahí.
 * Requiere TEST_DATABASE_URL apuntando a una base con database/schema.sql cargado.
 * Todo corre dentro de una transacción que se revierte al final: no deja datos.
 * Ejecutar: TEST_DATABASE_URL=postgres://... npm run test:pg
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('PgStandingRepository contra Postgres', () => {
  const client = new pg.Client({ connectionString: url });
  // Misma transacción externa para todo: withTransaction corre la operación sobre este cliente.
  const db = {
    query: (sql: string, params?: unknown[]) => client.query(sql, params),
    withTransaction: <T>(op: (c: pg.Client) => Promise<T>) => op(client),
  } as never;
  const repo = new PgStandingRepository(db);
  const results = new PgMatchResultRepository(db);

  const T = randomUUID() as UUID;
  const O = randomUUID() as UUID;
  const players: Record<string, UUID> = {};

  async function insertUser(nombre: string, apellido: string, rol: string): Promise<UUID> {
    const { rows } = await client.query<{ id: UUID }>(
      `INSERT INTO usuarios (email, password_hash, nombre, apellido)
       VALUES ($1, 'x', $2, $3) RETURNING id`,
      [`${randomUUID()}@test.local`, nombre, apellido],
    );
    const id = rows[0].id;
    await client.query(
      `INSERT INTO usuario_roles (usuario_id, rol_id) SELECT $1, id FROM roles WHERE nombre = $2`,
      [id, rol],
    );
    return id;
  }

  beforeAll(async () => {
    await client.connect();
    await client.query('BEGIN');
    const admin = await insertUser('Admin', 'Test', 'ADMIN');
    for (const [key, nombre, apellido] of [
      ['p1', 'Ana', 'Exacta'],
      ['p2', 'Bruno', 'Exacto'],
      ['p3', 'Zoe', 'Buscada'],
      ['p4', 'Carlos', 'Erra'],
      ['p5', 'Dani', 'Nada'],
    ]) {
      players[key] = await insertUser(nombre, apellido, 'JUGADOR');
    }
    const { rows: dep } = await client.query<{ id: UUID }>(
      `INSERT INTO deportes (nombre, tipo_marcador) VALUES ($1, 'goles') RETURNING id`,
      [`Futbol ${randomUUID()}`],
    );
    for (const id of [T, O]) {
      await client.query(
        `INSERT INTO torneos (id, organizador_id, deporte_id, nombre, cantidad_rondas, formato, visibilidad, puestos_con_premio)
         VALUES ($1, $2, $3, 'Torneo test', 3, 'liga', 'publico', 3)`,
        [id, admin, dep[0].id],
      );
      await client.query(
        `INSERT INTO torneo_reglas_puntuacion (torneo_id, codigo, puntos)
         VALUES ($1, 'resultado_exacto', 3), ($1, 'acierto_ganador', 1)`,
        [id],
      );
    }
    const equipos: UUID[] = [];
    for (let i = 0; i < 4; i++) {
      const { rows } = await client.query<{ id: UUID }>(
        `INSERT INTO equipos (nombre) VALUES ($1) RETURNING id`,
        [`Equipo ${i} ${randomUUID()}`],
      );
      equipos.push(rows[0].id);
    }
    const te = async (torneo: UUID, equipo: UUID) =>
      (
        await client.query<{ id: UUID }>(
          `INSERT INTO torneo_equipos (torneo_id, equipo_id) VALUES ($1, $2) RETURNING id`,
          [torneo, equipo],
        )
      ).rows[0].id;
    const [t1, t2, t3, t4] = [
      await te(T, equipos[0]),
      await te(T, equipos[1]),
      await te(T, equipos[2]),
      await te(T, equipos[3]),
    ];
    const [o1, o2] = [await te(O, equipos[0]), await te(O, equipos[1])];
    const ronda = async (torneo: UUID) =>
      (
        await client.query<{ id: UUID }>(
          `INSERT INTO rondas (torneo_id, numero) VALUES ($1, 1) RETURNING id`,
          [torneo],
        )
      ).rows[0].id;
    const rT = await ronda(T);
    const rO = await ronda(O);
    // Se crean pendientes; los resultados se cargan al final con el repositorio real.
    const partido = async (r: UUID, l: UUID, v: UUID) =>
      (
        await client.query<{ id: UUID }>(
          `INSERT INTO partidos (ronda_id, torneo_equipo_local_id, torneo_equipo_visitante_id)
           VALUES ($1, $2, $3) RETURNING id`,
          [r, l, v],
        )
      ).rows[0].id;
    const jugadoT = await partido(rT, t1, t2);
    const pendienteT = await partido(rT, t3, t4);
    const jugadoO = await partido(rO, o1, o2);

    for (const key of Object.keys(players)) {
      await client.query(`INSERT INTO torneo_participantes (torneo_id, usuario_id) VALUES ($1, $2)`, [
        T,
        players[key],
      ]);
    }
    await client.query(`INSERT INTO torneo_participantes (torneo_id, usuario_id) VALUES ($1, $2)`, [
      O,
      players.p2,
    ]);

    // Misma fecha de carga para todos: el desempate por fecha no separa a nadie.
    const pron = (partidoId: UUID, user: UUID, ml: number, mv: number) =>
      client.query(
        `INSERT INTO pronosticos (partido_id, usuario_id, cargado_por_usuario_id, marcador_local,
                                  marcador_visitante, created_at)
         VALUES ($1, $2, $2, $3, $4, '2026-01-01T00:00:00Z')`,
        [partidoId, user, ml, mv],
      );
    await pron(jugadoT, players.p1, 2, 1); // exacto: 3
    await pron(pendienteT, players.p1, 0, 0); // partido pendiente: no suma
    await pron(jugadoT, players.p2, 2, 1); // exacto: 3
    await pron(jugadoO, players.p2, 1, 0); // exacto en OTRO torneo: no suma
    await pron(jugadoT, players.p3, 3, 0); // acierta ganador: 1
    await pron(jugadoT, players.p4, 0, 2); // erra: 0
    // p5 no pronostica: 0 puntos y sin fecha (último)

    const allow = () => undefined;
    await results.record({ tournamentId: T, matchId: jugadoT, score: { home: 2, away: 1 }, recordedBy: admin }, allow);
    await results.record({ tournamentId: O, matchId: jugadoO, score: { home: 1, away: 0 }, recordedBy: admin }, allow);
  });

  afterAll(async () => {
    await client.query('ROLLBACK');
    await client.end();
  });

  it('RANK con empate 1, 1, 3 y orden completo', async () => {
    const page = await repo.rank(T, {}, { page: 1, limit: 20 });
    const byUser = new Map(page.items.map((i) => [i.user.id, i]));
    expect(page.total).toBe(5);
    expect(byUser.get(players.p1)?.position).toBe(1);
    expect(byUser.get(players.p2)?.position).toBe(1);
    expect(byUser.get(players.p3)?.position).toBe(3);
    expect(byUser.get(players.p4)?.position).toBe(4);
    expect(byUser.get(players.p5)?.position).toBe(5);
  });

  it('un acierto exacto en partido jugado da puntos > 0', async () => {
    const page = await repo.rank(T, {}, { page: 1, limit: 20 });
    const p1 = page.items.find((i) => i.user.id === players.p1);
    const p3 = page.items.find((i) => i.user.id === players.p3);
    expect(p1).toMatchObject({ points: 3, exactHits: 1, winnerHits: 1 });
    expect(p3).toMatchObject({ points: 1, exactHits: 0, winnerHits: 1 });
  });

  it('el partido pendiente no suma ni cuenta como evaluado', async () => {
    const page = await repo.rank(T, {}, { page: 1, limit: 20 });
    const p1 = page.items.find((i) => i.user.id === players.p1);
    expect(p1?.evaluated).toBe(1);
    expect(p1?.points).toBe(3);
  });

  it('los pronósticos de otro torneo no cuentan', async () => {
    const page = await repo.rank(T, {}, { page: 1, limit: 20 });
    const p2 = page.items.find((i) => i.user.id === players.p2);
    expect(p2).toMatchObject({ points: 3, exactHits: 1, evaluated: 1 });
  });

  it('la búsqueda conserva la posición real (3) y total=1', async () => {
    const page = await repo.rank(T, { text: 'Buscada' }, { page: 1, limit: 20 });
    expect(page.total).toBe(1);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ position: 3, user: { id: players.p3 } });
  });

  it('página fuera de rango sin búsqueda: total con el count de filas de posiciones', async () => {
    const page = await repo.rank(T, {}, { page: 9, limit: 20 });
    expect(page.items).toEqual([]);
    expect(page.total).toBe(5);
  });
});
