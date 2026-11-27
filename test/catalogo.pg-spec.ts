import { randomUUID, type UUID } from 'crypto';
import { readFileSync } from 'fs';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ListScoringTemplates } from '../src/application/catalog/list-scoring-templates.js';
import { ValidationFailedError } from '../src/application/auth/errors.js';
import { CreateTournament } from '../src/application/tournaments/create-tournament.js';
import { TournamentLockedError } from '../src/application/tournaments/errors.js';
import { ListTournaments } from '../src/application/tournaments/list-tournaments.js';
import { RecordMatchResult } from '../src/application/tournaments/record-match-result.js';
import {
  TEMPLATE_UNAVAILABLE_MESSAGE,
  TEMPLATE_WRONG_SPORT_MESSAGE,
} from '../src/application/tournaments/template-check.js';
import { UpdateTournament } from '../src/application/tournaments/update-tournament.js';
import { PgFixtureRepository } from '../src/infrastructure/persistence/pg-fixture.repository.js';
import { PgMatchResultRepository } from '../src/infrastructure/persistence/pg-match-result.repository.js';
import { PgScoringTemplateRepository } from '../src/infrastructure/persistence/pg-scoring-template.repository.js';
import { PgSportRepository } from '../src/infrastructure/persistence/pg-sport.repository.js';
import { PgTournamentCatalog } from '../src/infrastructure/persistence/pg-tournament-catalog.repository.js';
import { PgTournamentRepository } from '../src/infrastructure/persistence/pg-tournament.repository.js';
import { PgTournamentSupervisorRepository } from '../src/infrastructure/persistence/pg-tournament-supervisor.repository.js';
import { PgTestDb, withKickoff } from './support/pg-test-db.js';

/** Catálogo de deportes y plantillas (openspec/changes/catalogo-deportes-plantillas). */
const url = process.env.TEST_DATABASE_URL;
const MIGRATION = readFileSync(
  new URL('../database/migrations/2026-11-28-catalogo-deportes-plantillas.sql', import.meta.url),
  'utf8',
);
/** El cuerpo sin BEGIN/COMMIT, para correrlo dentro de una transacción que después se revierte. */
const MIGRATION_BODY = MIGRATION.replace(/^(BEGIN|COMMIT);$/gm, '');
const clock = { now: () => new Date() };

describe.skipIf(!url)('Catálogo de deportes y plantillas contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const db = pg.db as never;
  const sports = new PgSportRepository(db);
  const templates = new PgScoringTemplateRepository(db);
  const list = new ListScoringTemplates(templates);
  const catalog = new PgTournamentCatalog(db);
  const tournaments = new PgTournamentRepository(db);
  const create = new CreateTournament(tournaments, catalog, clock as never);
  const update = new UpdateTournament(tournaments, catalog, clock as never);
  const fixture = new PgFixtureRepository(db);
  const record = withKickoff(
    pg,
    new RecordMatchResult(tournaments, new PgTournamentSupervisorRepository(db), new PgMatchResultRepository(db)),
  );
  const tag = randomUUID().slice(0, 8);

  let ana: UUID;
  let beto: UUID;
  let sadmin: UUID;
  let futbol: UUID;
  let tenis: UUID;
  let sysAlfa: UUID;
  let sysZeta: UUID;
  let deAna: UUID;
  let deBeto: UUID;
  let tenisSys: UUID;

  const asAna = () => ({ userId: ana, roles: ['ADMIN'] });
  const asSadmin = () => ({ userId: sadmin, roles: ['SADMIN'] });

  async function template(
    sportId: UUID,
    nombre: string,
    opts: { owner?: UUID | null; exact?: number; winner?: number; active?: boolean } = {},
  ): Promise<UUID> {
    const { rows } = await pg.pool.query<{ id: UUID }>(
      `INSERT INTO plantillas_puntuacion (deporte_id, organizador_id, nombre, activa)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [sportId, opts.owner ?? null, nombre, opts.active ?? true],
    );
    const id = rows[0].id;
    if (opts.exact !== undefined) {
      await pg.pool.query(
        `INSERT INTO reglas_puntuacion (plantilla_id, codigo, puntos)
         VALUES ($1, 'resultado_exacto', $2), ($1, 'acierto_ganador', $3)`,
        [id, opts.exact, opts.winner ?? 0],
      );
    }
    return id;
  }

  async function newTournament(templateId: UUID | null, sportId = futbol, actor = asAna()) {
    const t = await create.execute(actor, {
      name: `Torneo ${tag}`,
      sportId,
      roundCount: 2,
      format: 'liga',
      visibility: 'publico',
      templateId,
    });
    pg.trackTournament(t.id);
    return t;
  }

  async function rulesOf(tournamentId: UUID): Promise<Record<string, number>> {
    const { rows } = await pg.pool.query<{ codigo: string; puntos: number }>(
      'SELECT codigo, puntos FROM torneo_reglas_puntuacion WHERE torneo_id = $1',
      [tournamentId],
    );
    return Object.fromEntries(rows.map((r) => [r.codigo, r.puntos]));
  }

  /** Corre `op` en una transacción propia y la revierte siempre (no deja rastros en la base compartida). */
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

  beforeAll(async () => {
    // La base de prueba viene de schema.sql (sin datos): la migración carga el seed.
    await pg.pool.query(MIGRATION);
    ana = await pg.user('Ana', tag, 'ADMIN');
    beto = await pg.user('Beto', tag, 'ADMIN');
    sadmin = await pg.user('Root', tag, 'SADMIN');
    futbol = await pg.sport(`Fut ${tag}`);
    tenis = await pg.sport(`Ten ${tag}`);
    sysZeta = await template(futbol, 'Zeta');
    sysAlfa = await template(futbol, 'alfa', { exact: 4, winner: 2 });
    deAna = await template(futbol, 'Beta', { owner: ana, exact: 7, winner: 0 });
    deBeto = await template(futbol, 'De Beto', { owner: beto, exact: 9, winner: 9 });
    tenisSys = await template(tenis, 'Clásica', { exact: 3, winner: 1 });
    await template(futbol, 'Inactiva', { active: false });
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  describe('GET /plantillas: visibilidad, filtros, orden y reglas', () => {
    it('ADMIN: las del sistema primero (por nombre), después las suyas; nunca las de otro', async () => {
      const res = await list.execute(asAna(), { sportId: futbol });
      expect(res.map((r) => r.template.id)).toEqual([sysAlfa, sysZeta, deAna]);
      expect(res.map((r) => r.template.isSystem)).toEqual([true, true, false]);
      expect(res.map((r) => r.rules)).toEqual([
        { exact: 4, winner: 2 },
        // Sin reglas: 0/0 (D12).
        { exact: 0, winner: 0 },
        { exact: 7, winner: 0 },
      ]);
    });

    it('d25: sin filtro de deporte, un ADMIN nunca recibe una personalizada ajena', async () => {
      const asBeto = await list.execute({ userId: beto, roles: ['ADMIN'] }, {});
      const owners = new Set(asBeto.map((r) => r.template.ownerId));
      expect([...owners].every((o) => o === null || o === beto)).toBe(true);
      expect(asBeto.map((r) => r.template.id)).toContain(deBeto);
      expect(asBeto.map((r) => r.template.id)).not.toContain(deAna);
    });

    it('SADMIN ve todas, con tipo y dueño', async () => {
      const res = await list.execute(asSadmin(), { sportId: futbol });
      expect(res.map((r) => r.template.id)).toEqual([sysAlfa, sysZeta, deAna, deBeto]);
      expect(res.find((r) => r.template.id === deBeto)?.template.ownerId).toBe(beto);
    });

    it('filtra por deporte; inexistente o inactivo devuelve []', async () => {
      expect((await list.execute(asAna(), { sportId: tenis })).map((r) => r.template.id)).toEqual([tenisSys]);
      expect(await list.execute(asSadmin(), { sportId: randomUUID() as UUID })).toEqual([]);
      const apagado = await pg.sport(`Apagado ${tag}`, false);
      await template(apagado, 'Clásica');
      expect(await list.execute(asSadmin(), { sportId: apagado })).toEqual([]);
    });

    it('GET /deportes: solo activos, ordenados por nombre', async () => {
      const a = await pg.sport(`aaa ${tag}`);
      const z = await pg.sport(`ZZZ ${tag}`);
      const off = await pg.sport(`mmm ${tag}`, false);
      const ids = (await sports.listActive()).map((s) => s.id);
      expect(ids).not.toContain(off);
      expect(ids.indexOf(a)).toBeLessThan(ids.indexOf(z));
    });
  });

  describe('modelo: índices únicos parciales', () => {
    it('"Clásica" del sistema y "Clásica" personal conviven en el mismo deporte; los duplicados no', async () => {
      const sport = await pg.sport();
      await template(sport, 'Clásica');
      await template(sport, 'Clásica', { owner: ana });
      await template(sport, 'Clásica', { owner: beto });
      await expect(template(sport, 'CLÁSICA')).rejects.toMatchObject({ code: '23505' });
      await expect(template(sport, 'clásica', { owner: ana })).rejects.toMatchObject({ code: '23505' });
    });
  });

  describe('POST/PATCH /torneos', () => {
    it('crea con una del sistema o propia y copia sus reglas', async () => {
      expect(await rulesOf((await newTournament(sysAlfa)).id)).toEqual({ resultado_exacto: 4, acierto_ganador: 2 });
      expect(await rulesOf((await newTournament(deAna)).id)).toEqual({ resultado_exacto: 7, acierto_ganador: 0 });
    });

    it('d25: la de otro organizador es 400 con el mismo mensaje que una inexistente', async () => {
      const ajena = await newTournament(deBeto).catch((e) => e);
      const inexistente = await newTournament(randomUUID() as UUID).catch((e) => e);
      expect(ajena).toBeInstanceOf(ValidationFailedError);
      expect(ajena.errors).toEqual([{ field: 'plantillaId', message: TEMPLATE_UNAVAILABLE_MESSAGE }]);
      expect(ajena.errors).toEqual(inexistente.errors);
    });

    it('de otro deporte es 400', async () => {
      const err = await newTournament(tenisSys).catch((e) => e);
      expect(err.errors).toEqual([{ field: 'plantillaId', message: TEMPLATE_WRONG_SPORT_MESSAGE }]);
    });

    it('PATCH plantillaId re-copia las reglas; null las borra; un SADMIN usa la del dueño, no la suya', async () => {
      const t = await newTournament(sysAlfa);
      await update.execute(asAna(), t.id, { templateId: deAna });
      expect(await rulesOf(t.id)).toEqual({ resultado_exacto: 7, acierto_ganador: 0 });
      expect((await tournaments.findById(t.id))?.templateId).toBe(deAna);

      const delSadmin = await template(futbol, `Root ${tag}`, { owner: sadmin, exact: 1 });
      const err = await update.execute(asSadmin(), t.id, { templateId: delSadmin }).catch((e) => e);
      expect(err.errors).toEqual([{ field: 'plantillaId', message: TEMPLATE_UNAVAILABLE_MESSAGE }]);
      await update.execute(asSadmin(), t.id, { templateId: sysAlfa });
      expect(await rulesOf(t.id)).toEqual({ resultado_exacto: 4, acierto_ganador: 2 });

      await update.execute(asAna(), t.id, { templateId: null });
      expect(await rulesOf(t.id)).toEqual({});
      expect((await tournaments.findById(t.id))?.templateId).toBeNull();
    });

    it('PATCH plantillaId con un partido jugado es 409 (también revalidado bajo el lock)', async () => {
      const t = await newTournament(sysAlfa);
      const [home, away] = [await fixture.addTeam(t.id, `L ${tag}`), await fixture.addTeam(t.id, `V ${tag}`)];
      const m = await fixture.createMatch({ tournamentId: t.id, round: 1, homeTeamId: home.id, awayTeamId: away.id, date: null });
      await record.execute(asAna(), t.id, m.id, { home: 1, away: 0 });

      await expect(update.execute(asAna(), t.id, { templateId: deAna })).rejects.toBeInstanceOf(TournamentLockedError);
      // El caso de uso ya chequeó antes: simula que el resultado entró entre su chequeo y el lock.
      const current = (await tournaments.findById(t.id))!;
      await expect(
        tournaments.update(current.with({ templateId: deAna }), null, { templateChanged: true }),
      ).rejects.toBeInstanceOf(TournamentLockedError);
      expect(await rulesOf(t.id)).toEqual({ resultado_exacto: 4, acierto_ganador: 2 });
      // La misma plantilla es un no-op.
      await expect(update.execute(asAna(), t.id, { templateId: sysAlfa, name: 'Otro' })).resolves.toMatchObject({
        name: 'Otro',
      });
    });

    it('un PATCH con una lectura vieja que no cambia la plantilla no pisa la que se cambió en paralelo', async () => {
      const t = await newTournament(sysAlfa);
      // B lee el torneo (plantilla sysAlfa) antes de que A lo cambie a la de Ana.
      const staleB = (await tournaments.findById(t.id))!;
      await update.execute(asAna(), t.id, { templateId: deAna });
      // B solo cambia el nombre, con su snapshot viejo.
      await tournaments.update(staleB.with({ name: `B ${tag}` }), null, { templateChanged: false });
      const after = (await tournaments.findById(t.id))!;
      expect(after.name).toBe(`B ${tag}`);
      // La plantilla y las reglas copiadas siguen siendo las de A (no sysAlfa con reglas de deAna).
      expect(after.templateId).toBe(deAna);
      expect(await rulesOf(t.id)).toEqual({ resultado_exacto: 7, acierto_ganador: 0 });
      // Si un PATCH viejo pide la plantilla que ya tiene, no re-copia ni choca con jugados.
      await tournaments.update(staleB.with({ templateId: deAna }), null, { templateChanged: true });
      expect(await rulesOf(t.id)).toEqual({ resultado_exacto: 7, acierto_ganador: 0 });
    });

    it('d25: GET /torneos no le muestra a Beto qué plantilla personalizada usa Ana', async () => {
      const propia = await newTournament(deAna);
      const delSistema = await newTournament(sysAlfa);
      const listing = new ListTournaments(tournaments);
      const templateOf = async (actor: { userId: UUID; roles: string[] } | null, all = false) => {
        const page = await listing.execute(actor, { page: 1, limit: 100, search: `Torneo ${tag}`, all });
        const byId = new Map(page.items.map((i) => [i.card.id, i.card as { templateId?: UUID | null }]));
        return [byId.get(propia.id)?.templateId, byId.get(delSistema.id)?.templateId];
      };
      expect(await templateOf({ userId: beto, roles: ['ADMIN'] })).toEqual([null, sysAlfa]);
      expect(await templateOf(null)).toEqual([null, sysAlfa]);
      expect(await templateOf(asAna())).toEqual([deAna, sysAlfa]);
      expect(await templateOf(asSadmin(), true)).toEqual([deAna, sysAlfa]);
    });

    it('cambiar el deporte sin plantilla nueva con la actual de otro deporte es 400', async () => {
      const t = await newTournament(sysAlfa);
      const err = await update.execute(asAna(), t.id, { sportId: tenis }).catch((e) => e);
      expect(err.errors?.[0]?.field).toBe('plantillaId');
      await expect(update.execute(asAna(), t.id, { sportId: tenis, templateId: tenisSys })).resolves.toMatchObject({
        sportId: tenis,
        templateId: tenisSys,
      });
      expect(await rulesOf(t.id)).toEqual({ resultado_exacto: 3, acierto_ganador: 1 });
    });

    it('crea torneos con las plantillas del seed, leídas por nombre (sin ids fijos)', async () => {
      const seedFutbol = (await sports.listActive()).find((s) => s.name === 'Fútbol');
      expect(seedFutbol?.markerType).toBe('goles');
      const options = await list.execute(asAna(), { sportId: seedFutbol!.id });
      const byName = (n: string) => options.find((o) => o.template.isSystem && o.template.name === n)!;
      expect(byName('Clásica').rules).toEqual({ exact: 3, winner: 1 });
      expect(byName('Exacta').rules).toEqual({ exact: 5, winner: 1 });
      const clasica = await newTournament(byName('Clásica').template.id, seedFutbol!.id);
      expect(await rulesOf(clasica.id)).toEqual({ resultado_exacto: 3, acierto_ganador: 1 });
      const exacta = await newTournament(byName('Exacta').template.id, seedFutbol!.id);
      expect(await rulesOf(exacta.id)).toEqual({ resultado_exacto: 5, acierto_ganador: 1 });
    });
  });

  describe('trigger fn_validar_torneo (defensa en profundidad)', () => {
    const insert = (organizer: UUID, sportId: UUID, templateId: UUID) =>
      pg.pool
        .query<{ id: UUID }>(
          `INSERT INTO torneos (organizador_id, deporte_id, plantilla_id, nombre, cantidad_rondas, formato, visibilidad)
           VALUES ($1, $2, $3, 'Directo', 1, 'liga', 'publico') RETURNING id`,
          [organizer, sportId, templateId],
        )
        .then((r) => {
          pg.trackTournament(r.rows[0].id);
          return r.rows[0].id;
        });

    it('rechaza una plantilla ajena o de otro deporte; acepta la propia', async () => {
      await expect(insert(ana, futbol, deBeto)).rejects.toThrow(/no esta disponible para este torneo/);
      await expect(insert(ana, futbol, tenisSys)).rejects.toThrow(/no esta disponible para este torneo/);
      await expect(insert(ana, futbol, deAna)).resolves.toBeDefined();
      const t = await insert(ana, futbol, sysAlfa);
      await expect(
        pg.pool.query('UPDATE torneos SET deporte_id = $2 WHERE id = $1', [t, tenis]),
      ).rejects.toThrow(/no esta disponible para este torneo/);
    });

    it('un torneo legado (plantilla de otro deporte) se edita sin error y sus reglas no cambian', async () => {
      const legacy = await template(futbol, `Legado ${tag}`, { exact: 2, winner: 1 });
      const t = await newTournament(legacy);
      await pg.pool.query('UPDATE plantillas_puntuacion SET deporte_id = $2 WHERE id = $1', [legacy, tenis]);
      await expect(update.execute(asAna(), t.id, { name: 'Legado editado' })).resolves.toMatchObject({
        name: 'Legado editado',
        templateId: legacy,
      });
      expect(await rulesOf(t.id)).toEqual({ resultado_exacto: 2, acierto_ganador: 1 });
    });
  });

  describe('migración', () => {
    const seedCount = async (q: pg.PoolClient | pg.Pool = pg.pool) =>
      (
        await q.query<{ n: string }>(
          `SELECT count(*) AS n FROM plantillas_puntuacion p JOIN deportes d ON d.id = p.deporte_id
           WHERE p.organizador_id IS NULL AND lower(d.nombre) IN ('fútbol', 'pádel', 'básquet', 'tenis')
             AND p.nombre IN ('Clásica', 'Exacta')`,
        )
      ).rows[0].n;

    it('dos corridas más no duplican deportes, plantillas ni reglas', async () => {
      await pg.pool.query(MIGRATION);
      await pg.pool.query(MIGRATION);
      expect(await seedCount()).toBe('8');
      const { rows } = await pg.pool.query<{ n: string }>(
        `SELECT count(*) AS n FROM deportes WHERE lower(nombre) IN ('fútbol', 'pádel', 'básquet', 'tenis')`,
      );
      expect(rows[0].n).toBe('4');
    });

    it('no reactiva bajas ni pisa puntos, nombres o descripciones (D11/d28)', async () => {
      await inRolledBackTx(async (client) => {
        await client.query(`UPDATE deportes SET activo = false WHERE nombre = 'Tenis'`);
        await client.query(
          `UPDATE plantillas_puntuacion SET activa = false, descripcion = 'mía'
           WHERE nombre = 'Exacta' AND deporte_id = (SELECT id FROM deportes WHERE nombre = 'Pádel')`,
        );
        await client.query(
          `UPDATE reglas_puntuacion SET puntos = 10 WHERE codigo = 'resultado_exacto' AND plantilla_id =
             (SELECT p.id FROM plantillas_puntuacion p JOIN deportes d ON d.id = p.deporte_id
              WHERE d.nombre = 'Fútbol' AND p.nombre = 'Clásica' AND p.organizador_id IS NULL)`,
        );
        await client.query(MIGRATION_BODY);
        const { rows } = await client.query(
          `SELECT
             (SELECT activo FROM deportes WHERE nombre = 'Tenis') AS tenis,
             (SELECT activa::text || ' ' || descripcion FROM plantillas_puntuacion
              WHERE nombre = 'Exacta' AND deporte_id = (SELECT id FROM deportes WHERE nombre = 'Pádel')) AS exacta,
             (SELECT r.puntos FROM reglas_puntuacion r JOIN plantillas_puntuacion p ON p.id = r.plantilla_id
              JOIN deportes d ON d.id = p.deporte_id
              WHERE d.nombre = 'Fútbol' AND p.nombre = 'Clásica' AND p.organizador_id IS NULL
                AND r.codigo = 'resultado_exacto') AS puntos`,
        );
        expect(rows[0]).toEqual({ tenis: false, exacta: 'false mía', puntos: 10 });
        expect(await seedCount(client)).toBe('8');
      });
    });

    /**
     * Base "anterior al cambio" dentro de una transacción revertida: sin las columnas nuevas y con
     * plantillas y torneos legados. El trigger se apaga para cargar los torneos (su versión nueva
     * lee columnas que todavía no existen) y se vuelve a prender antes de migrar.
     */
    async function legacyBase(
      client: pg.PoolClient,
      load: (q: (sql: string, params?: unknown[]) => Promise<unknown>) => Promise<void>,
    ): Promise<void> {
      await client.query('ALTER TABLE torneos DISABLE TRIGGER torneos_validar');
      await client.query('DELETE FROM plantillas_puntuacion');
      await client.query(
        'ALTER TABLE plantillas_puntuacion DROP COLUMN organizador_id CASCADE, DROP COLUMN deporte_id CASCADE',
      );
      await load((sql, params) => client.query(sql, params));
      await client.query('ALTER TABLE torneos ENABLE TRIGGER torneos_validar');
    }
    const LEGACY_TOURNAMENT = `
      INSERT INTO torneos (organizador_id, deporte_id, plantilla_id, nombre, cantidad_rondas, formato, visibilidad)
      VALUES ($1, $2, $3, 'Legado', 1, 'liga', 'publico')`;

    it('backfill: lo existente queda del sistema, con el deporte de sus torneos (uno o el de más torneos)', async () => {
      const uno = randomUUID();
      const varios = randomUUID();
      await inRolledBackTx(async (client) => {
        await legacyBase(client, async (q) => {
          await q(`INSERT INTO plantillas_puntuacion (id, nombre) VALUES ($1, 'Uno'), ($2, 'Varios')`, [uno, varios]);
          await q(`INSERT INTO reglas_puntuacion (plantilla_id, codigo, puntos) VALUES ($1, 'resultado_exacto', 8)`, [uno]);
          await q(LEGACY_TOURNAMENT, [ana, futbol, uno]);
          await q(LEGACY_TOURNAMENT, [ana, tenis, varios]);
          await q(LEGACY_TOURNAMENT, [ana, tenis, varios]);
          await q(LEGACY_TOURNAMENT, [ana, futbol, varios]);
        });
        await client.query(MIGRATION_BODY);
        const { rows } = await client.query(
          `SELECT id, deporte_id, organizador_id FROM plantillas_puntuacion WHERE id = ANY($1::uuid[]) ORDER BY nombre`,
          [[uno, varios]],
        );
        expect(rows).toEqual([
          { id: uno, deporte_id: futbol, organizador_id: null },
          { id: varios, deporte_id: tenis, organizador_id: null },
        ]);
        const reglas = await client.query('SELECT puntos FROM reglas_puntuacion WHERE plantilla_id = $1', [uno]);
        expect(reglas.rows).toEqual([{ puntos: 8 }]);
        expect(await seedCount(client)).toBe('8');
        // El torneo legado de Fútbol con "Varios" (ahora de Tenis) se sigue editando.
        await client.query(`UPDATE torneos SET nombre = 'Legado editado' WHERE plantilla_id = $1 AND deporte_id = $2`, [
          varios,
          futbol,
        ]);
      });
    });

    it('aborta (sin aplicar nada) si una plantilla existente no la usa ningún torneo', async () => {
      await inRolledBackTx(async (client) => {
        await legacyBase(client, async (q) => {
          await q(`INSERT INTO plantillas_puntuacion (nombre) VALUES ($1)`, [`Huérfana ${tag}`]);
        });
        await expect(client.query(MIGRATION_BODY)).rejects.toThrow(/Plantillas sin deporte.*Huérfana/);
      });
    });

    it('aborta si dos plantillas existentes quedarían con el mismo nombre en un deporte', async () => {
      const a = randomUUID();
      const b = randomUUID();
      await inRolledBackTx(async (client) => {
        await legacyBase(client, async (q) => {
          await q(`INSERT INTO plantillas_puntuacion (id, nombre) VALUES ($1, 'Doble'), ($2, 'doble')`, [a, b]);
          await q(LEGACY_TOURNAMENT, [ana, futbol, a]);
          await q(LEGACY_TOURNAMENT, [ana, futbol, b]);
        });
        await expect(client.query(MIGRATION_BODY)).rejects.toThrow(/mismo nombre/);
      });
    });
  });
});
