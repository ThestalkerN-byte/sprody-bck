import { randomBytes, type UUID } from 'crypto';
import { readFileSync } from 'fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SearchUsers } from '../src/application/users/search-users.js';
import type { FullUserSearchRow, RestrictedUserSearchRow } from '../src/domain/abstract/users/user-search.js';
import { UserSearchAudit } from '../src/domain/abstract/users/user-search-audit.js';
import { PgUserSearchRepository } from '../src/infrastructure/persistence/pg-user-search.repository.js';
import { PgTestDb } from './support/pg-test-db.js';

/** Buscador general de usuarios (openspec/changes/buscador-usuarios). */
const url = process.env.TEST_DATABASE_URL;
const MIGRATION = readFileSync(
  new URL('../database/migrations/2026-11-27-buscador-usuarios.sql', import.meta.url),
  'utf8',
);

describe.skipIf(!url)('Buscador de usuarios contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const repo = new PgUserSearchRepository(pg.db as never);
  const search = new SearchUsers(repo, new (class extends UserSearchAudit { record() {} })());
  // Etiqueta única (solo letras) para no chocar con datos de otros tests.
  const tag = 'q' + [...randomBytes(6)].map((b) => String.fromCharCode(97 + (b % 26))).join('');
  const created: UUID[] = [];
  let me: UUID;
  let sadmin: UUID;

  async function user(email: string, nombre: string, apellido: string | null, opts: { active?: boolean; roles?: string[] } = {}) {
    const { rows } = await pg.pool.query<{ id: UUID }>(
      `INSERT INTO usuarios (email, password_hash, nombre, apellido, activo) VALUES ($1, 'x', $2, $3, $4) RETURNING id`,
      [email, nombre, apellido, opts.active ?? true],
    );
    created.push(rows[0].id);
    for (const r of opts.roles ?? []) {
      await pg.pool.query(
        `INSERT INTO usuario_roles (usuario_id, rol_id) SELECT $1, id FROM roles WHERE nombre = $2`,
        [rows[0].id, r],
      );
    }
    return rows[0].id;
  }

  async function asAdmin(text: string, limit = 10) {
    const r = await search.execute({ userId: me, roles: ['ADMIN'] }, { text, limit });
    if (r.mode !== 'restricted') throw new Error('se esperaba modo restricted');
    return r as typeof r & { items: RestrictedUserSearchRow[] };
  }
  async function asSadmin(text: string, limit = 20) {
    const r = await search.execute({ userId: sadmin, roles: ['SADMIN'] }, { text, limit });
    if (r.mode !== 'full') throw new Error('se esperaba modo full');
    return r as typeof r & { items: FullUserSearchRow[] };
  }
  const ids = (r: { items: { id: UUID }[] }) => r.items.map((i) => i.id);

  let exact: UUID, emailPrefix: UUID, namePrefix: UUID, substring: UUID, inactive: UUID, underscore: UUID;

  beforeAll(async () => {
    me = await user(`${tag}.me@x.com`, `${tag}Admin`, 'Yo', { roles: ['ADMIN'] });
    sadmin = await user(`${tag}.root@x.com`, `${tag}Root`, null, { roles: ['SADMIN'] });
    // Relevancia para el texto `${tag}ana`.
    exact = await user(`${tag}ana`, 'Zeta', 'Exacto', { roles: ['JUGADOR', 'ADMIN'] });
    emailPrefix = await user(`${tag}ana.prefijo@x.com`, 'Yago', 'Mail');
    namePrefix = await user(`n${tag}@x.com`, `${tag}ana`, 'Nombre');
    substring = await user(`mari${tag}ana@x.com`, 'Xenia', 'Sub');
    inactive = await user(`${tag}ana.baja@x.com`, `${tag}ana`, 'Inactiva', { active: false });
    underscore = await user(`${tag}a_b@x.com`, 'Guion', 'Bajo');
    await user(`${tag}axb@x.com`, 'Equis', 'Medio');
    await pg.pool.query(`INSERT INTO usuarios (email, password_hash, nombre) VALUES ($1, 'x', 'Cien') RETURNING id`, [
      `${tag}100pct@x.com`,
    ]).then((r) => created.push(r.rows[0].id));
  });

  afterAll(async () => {
    await pg.pool.query('DELETE FROM usuarios WHERE id = ANY($1::uuid[])', [created]);
    await pg.cleanup();
  });

  it('SADMIN: orden por relevancia (email exacto, prefijo de email, prefijo de nombre, subcadena) e incluye inactivos', async () => {
    const r = await asSadmin(`${tag}ana`);
    // inactive también empieza su email con el texto (rank 1) y su nombre ordena antes que 'Yago'.
    expect(ids(r)).toEqual([exact, inactive, emailPrefix, namePrefix, substring]);
    expect(r.items.find((i) => i.id === inactive)?.active).toBe(false);
    expect(r.items[0].roles).toEqual(['ADMIN', 'JUGADOR']);
  });

  it('el usuario que busca no aparece (en los dos modos)', async () => {
    expect(ids(await asSadmin(`${tag}root`))).not.toContain(sadmin);
    expect(ids(await asAdmin(`${tag}Admin Yo`))).not.toContain(me);
    expect(ids(await asSadmin(`${tag}Admin`))).toContain(me);
  });

  it('escape: `_` y `%` se buscan literalmente', async () => {
    expect(ids(await asSadmin(`${tag}a_b`))).toEqual([underscore]);
    expect((await asSadmin(`${tag}%`)).items).toHaveLength(0);
    expect((await asSadmin('%%%')).items.every((i) => i.email.includes('%%%'))).toBe(true);
  });

  it('ADMIN: el email exacto (sin distinguir mayúsculas) matchea; la subcadena o el prefijo de email no', async () => {
    const r = await asAdmin(`${tag}ANA`);
    expect(ids(r)).toEqual([exact, namePrefix]);
    expect(r.items[0].email).toBe(`${tag}ana`);
    expect(r.items[1].email).toBeNull();
    expect((await asAdmin(`${tag}ana.prefijo`)).items).toHaveLength(0);
    expect((await asAdmin('@x.com')).items).toHaveLength(0);
    expect((await asAdmin('.com')).items).toHaveLength(0);
    expect((await asAdmin(`mari${tag}`)).items).toHaveLength(0);
  });

  it('ADMIN: la fila restringida no trae email (salvo exacto), roles, activo ni supervisión desde la base', async () => {
    const rows = await repo.searchRestricted({ text: `${tag}ana`, excludeUserId: me }, 10);
    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(['email', 'firstName', 'id', 'lastName']);
      expect(row.email === null || row.email.toLowerCase() === `${tag}ana`).toBe(true);
    }
  });

  it('ADMIN: prefijo de "nombre apellido", no subcadena; excluye inactivos', async () => {
    expect(ids(await asAdmin(`${tag}ana Nom`))).toEqual([namePrefix]);
    expect((await asAdmin(`${tag.slice(1)}ana Nom`)).items).toHaveLength(0);
    expect(ids(await asAdmin(`${tag}ana`))).not.toContain(inactive);
  });

  it('ADMIN: limit se recorta a 10 y hayMas avisa que hay más', async () => {
    for (let i = 0; i < 12; i++) await user(`${tag}.m${i}@x.com`, `${tag}Masivo`, `N${i}`);
    const r = await asAdmin(`${tag}Masivo`, 20);
    expect(r.items).toHaveLength(10);
    expect(r).toMatchObject({ limit: 10, hasMore: true });
  });

  it('supervisedTournamentId refleja el torneo supervisado', async () => {
    const org = await pg.user('Org', tag, 'ADMIN');
    const t = await pg.tournament(org);
    await pg.pool.query(`INSERT INTO usuario_roles (usuario_id, rol_id) SELECT $1, id FROM roles WHERE nombre = 'SUPERVISOR' ON CONFLICT DO NOTHING`, [emailPrefix]);
    await pg.pool.query(`INSERT INTO torneo_supervisores (torneo_id, usuario_id) VALUES ($1, $2)`, [t, emailPrefix]);
    const r = await asSadmin(`${tag}ana.prefijo`);
    expect(r.items[0]).toMatchObject({ id: emailPrefix, supervisedTournamentId: t });
  });

  it('la migración es idempotente y crea los cuatro índices', async () => {
    await pg.pool.query(MIGRATION);
    await pg.pool.query(MIGRATION);
    const { rows } = await pg.pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'usuarios' AND indexname LIKE '%trgm%' ORDER BY indexname`,
    );
    expect(rows.map((r) => r.indexname)).toEqual([
      'usuarios_apellido_trgm_idx',
      'usuarios_email_trgm_idx',
      'usuarios_nombre_completo_trgm_idx',
      'usuarios_nombre_trgm_idx',
    ]);
  });
});
