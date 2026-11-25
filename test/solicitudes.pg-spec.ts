import { type UUID } from 'crypto';
import { readFileSync } from 'fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ListJoinRequests } from '../src/application/tournaments/list-join-requests.js';
import { PgJoinRequestListingRepository } from '../src/infrastructure/persistence/pg-join-request-listing.repository.js';
import { PgTournamentRepository } from '../src/infrastructure/persistence/pg-tournament.repository.js';
import { PgTournamentSupervisorRepository } from '../src/infrastructure/persistence/pg-tournament-supervisor.repository.js';
import { PgTestDb } from './support/pg-test-db.js';

/** Listado paginado de solicitudes de ingreso (openspec/changes/solicitudes-paginado). */
const url = process.env.TEST_DATABASE_URL;
const MIGRATION = readFileSync(
  new URL('../database/migrations/2026-11-26-solicitudes-paginado.sql', import.meta.url),
  'utf8',
);

describe.skipIf(!url)('Solicitudes paginadas contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const db = pg.db as never;
  const listing = new PgJoinRequestListingRepository(db);
  const list = new ListJoinRequests(
    new PgTournamentRepository(db),
    new PgTournamentSupervisorRepository(db),
    listing,
  );
  let admin: UUID;

  async function privateTournament(): Promise<UUID> {
    const t = await pg.tournament(admin);
    await pg.pool.query(`UPDATE torneos SET visibilidad = 'privado' WHERE id = $1`, [t]);
    return t;
  }

  /** Crea una solicitud pendiente con fecha fija; si `estado` es otro, la resuelve el admin. */
  async function request(
    t: UUID,
    u: UUID,
    at: string,
    estado: 'pendiente' | 'aceptada' | 'rechazada' = 'pendiente',
    id?: string,
  ): Promise<UUID> {
    const { rows } = await pg.pool.query<{ id: UUID }>(
      `INSERT INTO torneo_solicitudes (id, torneo_id, usuario_id, solicitada_en)
       VALUES (COALESCE($4::uuid, gen_random_uuid()), $1, $2, $3) RETURNING id`,
      [t, u, at, id ?? null],
    );
    if (estado !== 'pendiente') {
      await pg.pool.query(
        `UPDATE torneo_solicitudes SET estado = $2, resuelta_en = now(), resuelta_por = $3 WHERE id = $1`,
        [rows[0].id, estado, admin],
      );
    }
    return rows[0].id;
  }

  beforeAll(async () => {
    admin = await pg.user('Admin', 'Solicitudes', 'ADMIN');
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  it('FIFO por solicitada_en con desempate por id; sin estado devuelve todas', async () => {
    const t = await privateTournament();
    const [a, b, c, d] = [
      await pg.user('Ana', 'Fifo', 'JUGADOR'),
      await pg.user('Beto', 'Fifo', 'JUGADOR'),
      await pg.user('Caro', 'Fifo', 'JUGADOR'),
      await pg.user('Dani', 'Fifo', 'JUGADOR'),
    ];
    await request(t, c, '2026-01-03T00:00:00Z', 'rechazada');
    // Misma fecha: desempata el id (el "aaaa…" va antes que el "ffff…").
    await request(t, b, '2026-01-01T00:00:00Z', 'pendiente', 'ffffffff-ffff-4fff-8fff-ffffffffffff');
    await request(t, a, '2026-01-01T00:00:00Z', 'pendiente', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
    await request(t, d, '2026-01-02T00:00:00Z', 'aceptada');

    const all = await listing.list(t, {}, { page: 1, limit: 10 });
    expect(all.total).toBe(4);
    expect(all.items.map((r) => r.requester.id)).toEqual([a, b, d, c]);
    expect(all.items[0].requester).toMatchObject({ firstName: 'Ana', lastName: 'Fifo' });
    expect(all.items[0].requester.email).toContain('@test.local');
    expect(all.items[2].request.resolvedBy).toBe(admin);
  });

  it('filtra por estado, pagina con total correcto y una página fuera de rango conserva el total', async () => {
    const t = await privateTournament();
    for (let i = 0; i < 5; i++) {
      const u = await pg.user(`P${i}`, 'Pag', 'JUGADOR');
      await request(t, u, `2026-02-0${i + 1}T00:00:00Z`, i < 3 ? 'pendiente' : 'rechazada');
    }
    const pending = await listing.list(t, { status: 'pendiente' }, { page: 2, limit: 2 });
    expect(pending.total).toBe(3);
    expect(pending.items).toHaveLength(1);
    expect(pending.items[0].request.status).toBe('pendiente');

    const rejected = await listing.list(t, { status: 'rechazada' }, { page: 1, limit: 10 });
    expect(rejected.total).toBe(2);
    expect(rejected.items.every((r) => r.request.status === 'rechazada')).toBe(true);

    const outOfRange = await listing.list(t, { status: 'pendiente' }, { page: 9, limit: 2 });
    expect(outOfRange).toMatchObject({ items: [], total: 3 });
    const outOfRangeSearch = await listing.list(t, { text: 'pag' }, { page: 9, limit: 2 });
    expect(outOfRangeSearch).toMatchObject({ items: [], total: 5 });
  });

  it('busca por nombre, apellido o parte del email, escapando % y _', async () => {
    const t = await privateTournament();
    const u = await pg.user('Zoe', 'Buscada', 'JUGADOR');
    const other = await pg.user('Otro', 'Nombre', 'JUGADOR');
    await request(t, u, '2026-03-01T00:00:00Z');
    await request(t, other, '2026-03-02T00:00:00Z');
    const { rows } = await pg.pool.query<{ email: string }>('SELECT email FROM usuarios WHERE id = $1', [u]);
    const emailPart = rows[0].email.slice(0, 8);

    expect((await listing.list(t, { text: 'zoe' }, { page: 1, limit: 10 })).items.map((r) => r.requester.id)).toEqual([u]);
    expect((await listing.list(t, { text: 'zoe busc' }, { page: 1, limit: 10 })).total).toBe(1);
    expect((await listing.list(t, { text: emailPart }, { page: 1, limit: 10 })).items[0].requester.id).toBe(u);
    expect((await listing.list(t, { text: '%%%' }, { page: 1, limit: 10 })).total).toBe(0);
    expect((await listing.list(t, { text: '___' }, { page: 1, limit: 10 })).total).toBe(0);
  });

  it('no mezcla solicitudes de otro torneo y respeta la autorización del caso de uso', async () => {
    const t = await privateTournament();
    const other = await privateTournament();
    const u = await pg.user('Solo', 'Este', 'JUGADOR');
    await request(t, u, '2026-04-01T00:00:00Z');
    await request(other, await pg.user('Del', 'Otro', 'JUGADOR'), '2026-04-01T00:00:00Z');

    const page = await list.execute({ userId: admin, roles: ['ADMIN'] }, t, { page: 1, limit: 10 });
    expect(page.items.map((r) => r.requester.id)).toEqual([u]);
    await expect(
      list.execute({ userId: u, roles: ['JUGADOR'] }, t, { page: 1, limit: 10 }),
    ).rejects.toThrow();
  });

  it('la búsqueda por email no encuentra a quien solo pidió entrar a otro torneo', async () => {
    const a = await privateTournament();
    const b = await privateTournament();
    const inA = await pg.user('Esta', 'EnA', 'JUGADOR');
    const onlyB = await pg.user('Solo', 'EnB', 'JUGADOR');
    await request(a, inA, '2026-05-01T00:00:00Z');
    await request(b, onlyB, '2026-05-01T00:00:00Z');
    const { rows } = await pg.pool.query<{ email: string }>('SELECT email FROM usuarios WHERE id = $1', [onlyB]);

    const full = await listing.list(a, { text: rows[0].email }, { page: 1, limit: 10 });
    expect(full).toMatchObject({ items: [], total: 0 });
    const part = await listing.list(a, { text: rows[0].email.slice(0, 8) }, { page: 1, limit: 10 });
    expect(part.items.map((r) => r.requester.id)).not.toContain(onlyB);
    expect((await listing.list(b, { text: rows[0].email }, { page: 1, limit: 10 })).items[0].requester.id).toBe(onlyB);
  });

  it('la migración es idempotente, crea el índice nuevo y borra el viejo', async () => {
    await pg.pool.query(MIGRATION);
    await pg.pool.query(MIGRATION);
    const { rows } = await pg.pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'torneo_solicitudes'`,
    );
    const names = rows.map((r) => r.indexname);
    expect(names).toContain('torneo_solicitudes_torneo_estado_fecha_idx');
    expect(names).not.toContain('torneo_solicitudes_torneo_id_estado_idx');
  });
});
