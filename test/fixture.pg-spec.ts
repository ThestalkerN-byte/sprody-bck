import { type UUID } from 'crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DuplicateTeamError,
  MatchNotEditableError,
  MatchNotFoundError,
  RoundNotFoundError,
  TeamAlreadyPlaysInRoundError,
  TeamNotFoundError,
} from '../src/application/tournaments/errors.js';
import { PgFixtureRepository } from '../src/infrastructure/persistence/pg-fixture.repository.js';
import { PgTestDb } from './support/pg-test-db.js';

/** Fixture (equipos y partidos) contra Postgres real. Ejecutar: TEST_DATABASE_URL=... npm run test:pg */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('PgFixtureRepository contra Postgres', () => {
  const pg = new PgTestDb(url ?? '');
  const repo = new PgFixtureRepository(pg.db as never);
  let T: UUID;
  let other: UUID;

  beforeAll(async () => {
    const admin = await pg.user('Admin', 'Fixture', 'ADMIN');
    T = await pg.tournament(admin, { rounds: 2 });
    other = await pg.tournament(admin, { rounds: 1 });
  });

  afterAll(async () => {
    await pg.cleanup();
  });

  it('equipos: alta, duplicado sin distinguir mayúsculas y listado ordenado', async () => {
    const b = await repo.addTeam(T, 'Zorros');
    const a = await repo.addTeam(T, 'alfa');
    await expect(repo.addTeam(T, 'zorros')).rejects.toBeInstanceOf(DuplicateTeamError);
    const teams = await repo.listTeams(T);
    expect(teams.map((t) => t.id)).toEqual([a.id, b.id]);
    // El mismo nombre en otro torneo reutiliza el equipo y no choca.
    await expect(repo.addTeam(other, 'Zorros')).resolves.toMatchObject({ name: 'Zorros' });
  });

  it('partidos: alta, validaciones de ronda, equipos ajenos y "un partido por fecha"', async () => {
    const [c, d, e, f] = await Promise.all(['C', 'D', 'E', 'F'].map((n) => repo.addTeam(T, `Eq ${n}`)));
    const alien = await repo.addTeam(other, 'Ajeno');
    const match = await repo.createMatch({
      tournamentId: T, round: 1, homeTeamId: c.id, awayTeamId: d.id, date: new Date('2099-01-01T00:00:00Z'),
    });
    expect(match).toMatchObject({ round: 1, status: 'pendiente', home: { id: c.id }, away: { id: d.id } });

    await expect(
      repo.createMatch({ tournamentId: T, round: 9, homeTeamId: e.id, awayTeamId: f.id, date: null }),
    ).rejects.toBeInstanceOf(RoundNotFoundError);
    await expect(
      repo.createMatch({ tournamentId: T, round: 1, homeTeamId: e.id, awayTeamId: alien.id, date: null }),
    ).rejects.toBeInstanceOf(TeamNotFoundError);
    await expect(
      repo.createMatch({ tournamentId: T, round: 1, homeTeamId: c.id, awayTeamId: e.id, date: null }),
    ).rejects.toBeInstanceOf(TeamAlreadyPlaysInRoundError);

    // Editar: cambiar fecha y equipos; un partido de otro torneo es 404.
    const edited = await repo.updateMatch({ tournamentId: T, matchId: match.id, awayTeamId: e.id, date: null });
    expect(edited).toMatchObject({ date: null, away: { id: e.id } });
    await expect(repo.updateMatch({ tournamentId: other, matchId: match.id, date: null })).rejects.toBeInstanceOf(
      MatchNotFoundError,
    );
  });

  it('no se edita un partido con pronósticos', async () => {
    const [g, h] = await Promise.all(['G', 'H'].map((n) => repo.addTeam(T, `Eq ${n}`)));
    const match = await repo.createMatch({ tournamentId: T, round: 2, homeTeamId: g.id, awayTeamId: h.id, date: null });
    const player = await pg.user('Jugador', 'Fixture', 'JUGADOR');
    await pg.pool.query('INSERT INTO torneo_participantes (torneo_id, usuario_id) VALUES ($1, $2)', [T, player]);
    await pg.pool.query(
      `INSERT INTO pronosticos (partido_id, usuario_id, cargado_por_usuario_id, marcador_local, marcador_visitante)
       VALUES ($1, $2, $2, 1, 0)`,
      [match.id, player],
    );
    await expect(repo.updateMatch({ tournamentId: T, matchId: match.id, date: null })).rejects.toBeInstanceOf(
      MatchNotEditableError,
    );
  });

  it('jornadas: resumen de todas, jornada por defecto e inexistente', async () => {
    const view = await repo.roundFixture(T, null);
    expect(view?.rounds.map((r) => r.number)).toEqual([1, 2]);
    expect(view?.round).toBe(1);
    expect(view?.matches.every((m) => m.round === 1)).toBe(true);
    expect(view?.now).toBeInstanceOf(Date);
    await expect(repo.roundFixture(T, 5)).resolves.toBeNull();
  });
});
