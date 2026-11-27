import { randomUUID, type UUID } from 'crypto';
import { readFileSync } from 'fs';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PgTournamentRepository } from '../src/infrastructure/persistence/pg-tournament.repository.js';
import { Tournament } from '../src/domain/tournament/tournament.js';
import { TournamentLockedError } from '../src/application/tournaments/errors.js';
import { PgTestDb } from './support/pg-test-db.js';

/** Inscripción del torneo: costo y alias (openspec/changes/inscripcion-torneo). */
const url = process.env.TEST_DATABASE_URL;
const MIGRATION = readFileSync(
  new URL('../database/migrations/2026-11-29-inscripcion-torneo.sql', import.meta.url),
  'utf8',
);
/** El cuerpo sin BEGIN/COMMIT, para correrlo dentro de una transacción que después se revierte. */
const MIGRATION_BODY = MIGRATION.replace(/^(BEGIN|COMMIT);$/gm, '');
const CONSTRAINTS = [
  'torneos_alias_transferencia_ck',
  'torneos_costo_inscripcion_ck',
  'torneos_inscripcion_completa_ck',
  'torneos_inscripcion_privado_ck',
];
const ALIAS = 'torneo.sprody.mp';

describe.skipIf(!url)('Inscripción del torneo contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const repo = new PgTournamentRepository(pg.db as never);
  let ana: UUID;
  let sport: UUID;

  beforeAll(async () => {
    ana = await pg.user('Ana', 'Inscripción', 'ADMIN');
    sport = await pg.sport();
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  function tournament(
    visibility: 'publico' | 'privado',
    fee: number | null,
    alias: string | null,
    token: string | null = null,
  ): Tournament {
    const t = new Tournament(
      randomUUID(), ana, sport, null, 'Copa inscripción', 2, 'liga', visibility,
      null, null, null, 'puntos_aciertos_fecha', 0, token, null, 'activo', fee, alias,
    );
    pg.trackTournament(t.id);
    return t;
  }

  async function inRolledBackTx(op: (client: pg.PoolClient) => Promise<void>): Promise<void> {
    const client = await pg.pool.connect();
    try {
      await client.query('BEGIN');
      await op(client);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }

  type Shape = { columns: unknown[]; constraints: unknown[]; comments: unknown[] };
  async function shape(q: pg.PoolClient | pg.Pool): Promise<Shape> {
    const columns = await q.query(
      `SELECT column_name, data_type, character_maximum_length, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_name = 'torneos' AND column_name IN ('costo_inscripcion', 'alias_transferencia')
       ORDER BY column_name`,
    );
    const constraints = await q.query(
      `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
       WHERE conrelid = 'torneos'::regclass AND conname = ANY($1::text[]) ORDER BY conname`,
      [CONSTRAINTS],
    );
    const comments = await q.query(
      `SELECT a.attname, col_description(a.attrelid, a.attnum) AS comment FROM pg_attribute a
       WHERE a.attrelid = 'torneos'::regclass AND a.attname IN ('costo_inscripcion', 'alias_transferencia')
       ORDER BY a.attname`,
    );
    return { columns: columns.rows, constraints: constraints.rows, comments: comments.rows };
  }

  describe('migración', () => {
    it('dos corridas sobre una base que ya la tiene (schema.sql) no fallan ni cambian nada', async () => {
      const before = await shape(pg.pool);
      expect(before.columns).toHaveLength(2);
      expect(before.constraints).toHaveLength(4);
      await pg.pool.query(MIGRATION);
      await pg.pool.query(MIGRATION);
      expect(await shape(pg.pool)).toEqual(before);
    });

    it('sobre el esquema anterior, con torneos: dos corridas dejan lo mismo que schema.sql y los existentes en NULL', async () => {
      const expected = await shape(pg.pool);
      const legacy = randomUUID();
      await inRolledBackTx(async (client) => {
        // Esquema anterior al cambio: sin las columnas (DROP COLUMN se lleva sus CHECK).
        await client.query('ALTER TABLE torneos DROP COLUMN costo_inscripcion, DROP COLUMN alias_transferencia');
        expect((await shape(client)).columns).toEqual([]);
        await client.query(
          `INSERT INTO torneos (id, organizador_id, deporte_id, nombre, cantidad_rondas, formato, visibilidad)
           VALUES ($1, $2, $3, 'Legado', 1, 'liga', 'privado')`,
          [legacy, ana, sport],
        );
        await client.query(MIGRATION_BODY);
        await client.query(MIGRATION_BODY);
        expect(await shape(client)).toEqual(expected);
        const { rows } = await client.query(
          'SELECT costo_inscripcion, alias_transferencia FROM torneos WHERE id = $1',
          [legacy],
        );
        expect(rows).toEqual([{ costo_inscripcion: null, alias_transferencia: null }]);
      });
    });
  });

  describe('CHECK', () => {
    const insert = (client: pg.PoolClient, visibility: string, fee: unknown, alias: unknown) =>
      client.query(
        `INSERT INTO torneos (organizador_id, deporte_id, nombre, cantidad_rondas, formato, visibilidad,
                              costo_inscripcion, alias_transferencia)
         VALUES ($1, $2, 'Check', 1, 'liga', $3, $4, $5)`,
        [ana, sport, visibility, fee, alias],
      );

    it.each([
      ['costo sin alias', 'privado', 5000, null, 'torneos_inscripcion_completa_ck'],
      ['alias sin costo', 'privado', null, ALIAS, 'torneos_inscripcion_completa_ck'],
      ['público con costo', 'publico', 5000, ALIAS, 'torneos_inscripcion_privado_ck'],
      ['costo 0', 'privado', 0, ALIAS, 'torneos_costo_inscripcion_ck'],
      ['costo > máximo', 'privado', 1_000_000_000, ALIAS, 'torneos_costo_inscripcion_ck'],
      ['alias con espacio', 'privado', 5000, 'mi alias', 'torneos_alias_transferencia_ck'],
      ['alias de 5', 'privado', 5000, 'abcde', 'torneos_alias_transferencia_ck'],
      ['21 dígitos', 'privado', 5000, '1'.repeat(21), 'torneos_alias_transferencia_ck'],
      ['alias con ñ', 'privado', 5000, 'año.torneo', 'torneos_alias_transferencia_ck'],
    ])('rechaza %s', async (_name, visibility, fee, alias, constraint) => {
      await inRolledBackTx(async (client) => {
        await expect(insert(client, visibility, fee, alias)).rejects.toMatchObject({ constraint });
      });
    });

    it('acepta privado con alias o CBU, y gratis en los dos', async () => {
      await inRolledBackTx(async (client) => {
        await insert(client, 'privado', 1, ALIAS);
        await insert(client, 'privado', 999_999_999, '0000003100010000000001');
        await insert(client, 'privado', 5000, 'TORNEO.Sprody-MP');
        await insert(client, 'privado', null, null);
        await insert(client, 'publico', null, null);
      });
    });
  });

  describe('PgTournamentRepository', () => {
    it('create / findById / findByInvitationToken / search leen y escriben costo y alias', async () => {
      const token = `tok-${randomUUID()}`;
      const t = tournament('privado', 5000, ALIAS, token);
      await repo.create(t);
      expect(await repo.findById(t.id)).toMatchObject({ entryFee: 5000, transferAlias: ALIAS });
      expect(await repo.findByInvitationToken(token)).toMatchObject({ entryFee: 5000, transferAlias: ALIAS });
      const page = await repo.search({ sportId: sport }, { page: 1, limit: 50 });
      expect(page.items.find((c) => c.id === t.id)).toMatchObject({ entryFee: 5000, transferAlias: ALIAS });
    });

    it('update cambia el monto, pasa a gratis y a público con costo null', async () => {
      const t = tournament('privado', 5000, ALIAS, `tok-${randomUUID()}`);
      await repo.create(t);
      await repo.update(t.with({ entryFee: 8000, transferAlias: '0000003100010000000001' }), null);
      expect(await repo.findById(t.id)).toMatchObject({ entryFee: 8000, transferAlias: '0000003100010000000001' });
      await repo.update(t.with({ entryFee: null, transferAlias: null }), null);
      expect(await repo.findById(t.id)).toMatchObject({ entryFee: null, transferAlias: null });
      await repo.update(
        t.with({ visibility: 'publico', entryFee: null, transferAlias: null, invitationToken: null }),
        null,
      );
      expect(await repo.findById(t.id)).toMatchObject({ visibility: 'publico', entryFee: null, transferAlias: null });
    });

    it('PATCH con una lectura vieja: 409 si cambió visibilidad o inscripción; conserva el link vigente', async () => {
      const oldToken = `tok-${randomUUID()}`;
      const read = tournament('privado', 5000, ALIAS, oldToken);
      await repo.create(read);
      const before = { visibility: read.visibility, entryFee: read.entryFee, transferAlias: read.transferAlias };
      // A pasa el torneo a público (vacía costo, alias y link).
      await repo.update(read.with({ visibility: 'publico', entryFee: null, transferAlias: null, invitationToken: null }), null, { before });
      // B (leyó antes que A) cambia el nombre: escribiría privado + alias + link viejo.
      await expect(repo.update(read.with({ name: 'Otro nombre' }), null, { before })).rejects.toBeInstanceOf(
        TournamentLockedError,
      );
      expect(await repo.findById(read.id)).toMatchObject({
        name: 'Copa inscripción', visibility: 'publico', entryFee: null, transferAlias: null, invitationToken: null,
      });

      // El link se regeneró en paralelo: un PATCH que no toca la visibilidad no revive el viejo.
      const other = tournament('privado', 5000, ALIAS, oldToken);
      await repo.create(other);
      const newToken = `tok-${randomUUID()}`;
      await repo.setInvitationToken(other.id, newToken);
      await repo.update(other.with({ entryFee: 7000 }), null, {
        before: { visibility: 'privado', entryFee: 5000, transferAlias: ALIAS },
      });
      expect(await repo.findById(other.id)).toMatchObject({ entryFee: 7000, invitationToken: newToken });
    });

    it('un público con costo no llega a la base: el CHECK lo frena', async () => {
      const t = tournament('publico', null, null);
      await repo.create(t);
      await expect(repo.update(t.with({ entryFee: 5000, transferAlias: ALIAS }), null)).rejects.toMatchObject({
        constraint: 'torneos_inscripcion_privado_ck',
      });
    });
  });
});
