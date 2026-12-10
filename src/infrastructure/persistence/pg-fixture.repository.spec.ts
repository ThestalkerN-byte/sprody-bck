import { describe, expect, it, vi } from 'vitest';
import {
  DuplicateTeamError,
  MatchNotEditableError,
  MatchNotFoundError,
  RoundNotFoundError,
  TeamAlreadyPlaysInRoundError,
  TeamHasMatchesError,
  TeamNotFoundError,
  TournamentNotFoundError,
} from '../../application/tournaments/errors.js';
import { PgFixtureRepository } from './pg-fixture.repository.js';

const T = '88888888-8888-4888-8888-888888888888';
const M = '33333333-3333-4333-8333-333333333333';
const A = '44444444-4444-4444-8444-444444444444';
const B = '55555555-5555-4555-8555-555555555555';
const R = '66666666-6666-4666-8666-666666666666';

/** Cliente de transacción que responde en orden; registra SQL y parámetros. */
function txRepo(responses: { rows: unknown[] }[]) {
  const client = { query: vi.fn() };
  for (const r of responses) client.query.mockResolvedValueOnce(r);
  const db = {
    query: vi.fn(),
    withTransaction: vi.fn(async (op: (c: typeof client) => unknown) => op(client)),
  };
  return { repo: new PgFixtureRepository(db as never), client, db };
}

const matchRow = {
  id: M, ronda: 1, fecha: null, estado: 'pendiente', marcador_local: null, marcador_visitante: null,
  local_id: A, local_nombre: 'A', visitante_id: B, visitante_nombre: 'B',
};

describe('PgFixtureRepository', () => {
  it('toda escritura toma primero el lock del torneo (FOR NO KEY UPDATE)', async () => {
    const { repo, client } = txRepo([{ rows: [] }]);
    await expect(repo.addTeam(T as never, 'A')).rejects.toBeInstanceOf(TournamentNotFoundError);
    expect(client.query.mock.calls[0][0]).toContain('FOR NO KEY UPDATE');
    expect(client.query.mock.calls[0][1]).toEqual([T]);
  });

  it('addTeam: 409 si el nombre ya está en el torneo (sin distinguir mayúsculas)', async () => {
    const { repo, client } = txRepo([{ rows: [{ id: T }] }, { rows: [{ 1: 1 }] }]);
    await expect(repo.addTeam(T as never, 'pumas')).rejects.toBeInstanceOf(DuplicateTeamError);
    expect(client.query.mock.calls[1][0]).toContain('lower(e.nombre) = lower($2)');
  });

  it('addTeam: reutiliza el equipo existente y lo vincula al torneo', async () => {
    const { repo, client } = txRepo([
      { rows: [{ id: T }] },
      { rows: [] },
      { rows: [{ id: A, nombre: 'Pumas' }] },
      { rows: [{ id: B }] },
    ]);
    await expect(repo.addTeam(T as never, 'pumas')).resolves.toEqual({ id: B, name: 'Pumas' });
    expect(client.query.mock.calls[3][1]).toEqual([T, A]);
  });

  it('createMatch: 404 si la ronda no es del torneo', async () => {
    const { repo } = txRepo([{ rows: [{ id: T }] }, { rows: [] }]);
    await expect(
      repo.createMatch({ tournamentId: T as never, round: 9, homeTeamId: A as never, awayTeamId: B as never, date: null }),
    ).rejects.toBeInstanceOf(RoundNotFoundError);
  });

  it('createMatch: 404 si un equipo no es del torneo, 409 si ya juega en la ronda', async () => {
    const base = [{ rows: [{ id: T }] }, { rows: [{ id: R }] }];
    const missing = txRepo([...base, { rows: [{ id: A }] }]);
    await expect(
      missing.repo.createMatch({ tournamentId: T as never, round: 1, homeTeamId: A as never, awayTeamId: B as never, date: null }),
    ).rejects.toBeInstanceOf(TeamNotFoundError);
    expect(missing.client.query.mock.calls[2][1]).toEqual([T, [A, B]]);

    const busy = txRepo([...base, { rows: [{ id: A }, { id: B }] }, { rows: [{ 1: 1 }] }]);
    await expect(
      busy.repo.createMatch({ tournamentId: T as never, round: 1, homeTeamId: A as never, awayTeamId: B as never, date: null }),
    ).rejects.toBeInstanceOf(TeamAlreadyPlaysInRoundError);
  });

  it('updateMatch: partido de otro torneo = 404; jugado o con pronósticos = 409', async () => {
    const notFound = txRepo([{ rows: [{ id: T }] }, { rows: [] }]);
    await expect(
      notFound.repo.updateMatch({ tournamentId: T as never, matchId: M as never, date: null }),
    ).rejects.toBeInstanceOf(MatchNotFoundError);
    const sql: string = notFound.client.query.mock.calls[1][0];
    expect(sql).toContain('r.torneo_id = $1');
    expect(notFound.client.query.mock.calls[1][1]).toEqual([T, M]);

    const row = { ronda_id: R, estado: 'pendiente', fecha: null, local_id: A, visitante_id: B, con_pronosticos: true };
    const withPredictions = txRepo([{ rows: [{ id: T }] }, { rows: [row] }]);
    await expect(
      withPredictions.repo.updateMatch({ tournamentId: T as never, matchId: M as never, date: null }),
    ).rejects.toBeInstanceOf(MatchNotEditableError);
    const played = txRepo([{ rows: [{ id: T }] }, { rows: [{ ...row, estado: 'jugado', con_pronosticos: false }] }]);
    await expect(
      played.repo.updateMatch({ tournamentId: T as never, matchId: M as never, date: null }),
    ).rejects.toBeInstanceOf(MatchNotEditableError);
  });

  it('updateMatch: solo la fecha no revalida equipos y conserva los actuales', async () => {
    const row = { ronda_id: R, estado: 'pendiente', fecha: null, local_id: A, visitante_id: B, con_pronosticos: false };
    const { repo, client } = txRepo([{ rows: [{ id: T }] }, { rows: [row] }, { rows: [] }, { rows: [matchRow] }]);
    const date = new Date('2026-12-01T20:00:00Z');
    const match = await repo.updateMatch({ tournamentId: T as never, matchId: M as never, date });
    expect(client.query.mock.calls[2][1]).toEqual([M, A, B, date]);
    expect(match).toMatchObject({ id: M, home: { id: A, name: 'A' }, away: { id: B, name: 'B' } });
  });

  it('roundFixture: jornada inexistente = null; sin jornada usa la primera con pendientes', async () => {
    const { repo, db } = txRepo([]);
    db.query.mockResolvedValueOnce({
      rows: [
        { numero: 1, partidos: 2, pendientes: 0 },
        { numero: 2, partidos: 1, pendientes: 1 },
      ],
    });
    await expect(repo.roundFixture(T as never, 5)).resolves.toBeNull();

    db.query
      .mockResolvedValueOnce({
        rows: [
          { numero: 1, partidos: 2, pendientes: 0 },
          { numero: 2, partidos: 1, pendientes: 1 },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ ...matchRow, ronda: 2 }] })
      .mockResolvedValueOnce({ rows: [{ ahora: new Date('2026-11-25T00:00:00Z') }] });
    const view = await repo.roundFixture(T as never, null);
    expect(view?.round).toBe(2);
    expect(db.query.mock.calls[2][1]).toEqual([T, 2]);
    expect(view?.matches[0]).toMatchObject({ id: M, round: 2 });
  });

  describe('removeTeam', () => {
    it('lock del torneo primero; equipo acotado al torneo; 404 si no está', async () => {
      const { repo, client } = txRepo([{ rows: [{ estado: 'activo' }] }, { rows: [] }]);
      await expect(repo.removeTeam(T as never, A as never)).rejects.toBeInstanceOf(TeamNotFoundError);
      expect(client.query.mock.calls[0][0]).toContain('FOR NO KEY UPDATE');
      expect(client.query.mock.calls[1][0]).toContain('te.torneo_id = $1 AND te.id = $2');
      expect(client.query.mock.calls[1][1]).toEqual([T, A]);
      expect(client.query).toHaveBeenCalledTimes(2);
    });

    it('409 con la cantidad si juega partidos; no borra', async () => {
      const { repo, client } = txRepo([{ rows: [{ estado: 'activo' }] }, { rows: [{ partidos: 2 }] }]);
      const error = await repo.removeTeam(T as never, A as never).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(TeamHasMatchesError);
      expect((error as TeamHasMatchesError).matches).toBe(2);
      expect(client.query.mock.calls.some((c) => /DELETE/.test(c[0]))).toBe(false);
    });

    it('sin partidos: borra solo el vínculo torneo_equipos', async () => {
      const { repo, client } = txRepo([{ rows: [{ estado: 'activo' }] }, { rows: [{ partidos: 0 }] }, { rows: [] }]);
      await expect(repo.removeTeam(T as never, A as never)).resolves.toBeUndefined();
      expect(client.query.mock.calls[2]).toEqual(['DELETE FROM torneo_equipos WHERE id = $1', [A]]);
    });
  });

  describe('deleteMatch', () => {
    const cmd = (deletePredictions = false) => ({
      tournamentId: T as never,
      matchId: M as never,
      deletePredictions,
    });
    const allow = () => undefined;

    it('lock del torneo primero; partido acotado al torneo y bloqueado; 404 si no está', async () => {
      const { repo, client } = txRepo([{ rows: [{ estado: 'activo' }] }, { rows: [] }]);
      const guard = vi.fn();
      await expect(repo.deleteMatch(cmd(), guard)).rejects.toBeInstanceOf(MatchNotFoundError);
      expect(client.query.mock.calls[0][0]).toContain('FOR NO KEY UPDATE');
      expect(client.query.mock.calls[1][0]).toContain('r.torneo_id = $1 AND p.id = $2');
      expect(client.query.mock.calls[1][0]).toContain('FOR UPDATE OF p');
      expect(client.query.mock.calls[1][1]).toEqual([T, M]);
      expect(guard).toHaveBeenCalledWith(null);
      expect(client.query).toHaveBeenCalledTimes(2);
    });

    it('la guardia decide con el estado leído bajo lock; si lanza no se borra', async () => {
      const { repo, client } = txRepo([
        { rows: [{ estado: 'activo' }] },
        { rows: [{ id: M, estado: 'pendiente', pronosticos: 3 }] },
      ]);
      const guard = vi.fn(() => {
        throw new MatchNotEditableError('no');
      });
      await expect(repo.deleteMatch(cmd(), guard)).rejects.toBeInstanceOf(MatchNotEditableError);
      expect(guard).toHaveBeenCalledWith({ matchId: M, status: 'pendiente', predictions: 3 });
      expect(client.query.mock.calls.some((c) => /DELETE/.test(c[0]))).toBe(false);
    });

    it('sin pronósticos: borra y no toca posiciones', async () => {
      const { repo, client } = txRepo([
        { rows: [{ estado: 'activo' }] },
        { rows: [{ id: M, estado: 'pendiente', pronosticos: 0 }] },
        { rows: [matchRow] },
        { rows: [] },
      ]);
      await expect(repo.deleteMatch(cmd(), allow)).resolves.toMatchObject({
        match: { id: M },
        deletedPredictions: 0,
        updatedStandings: 0,
      });
      expect(client.query.mock.calls[3]).toEqual(['DELETE FROM partidos WHERE id = $1', [M]]);
      expect(client.query).toHaveBeenCalledTimes(4);
    });

    it('con pronósticos: recalcula totales y, si cambiaron, puestos', async () => {
      const { repo, client } = txRepo([
        { rows: [{ estado: 'activo' }] },
        { rows: [{ id: M, estado: 'pendiente', pronosticos: 2 }] },
        { rows: [matchRow] },
        { rows: [] },
        { rows: [{ id: 'p1' }] },
        { rows: [{ id: 'p1' }, { id: 'p2' }] },
      ]);
      await expect(repo.deleteMatch(cmd(true), allow)).resolves.toMatchObject({
        deletedPredictions: 2,
        updatedStandings: 2,
      });
      expect(client.query.mock.calls[4][0]).toContain('INSERT INTO posiciones');
      expect(client.query.mock.calls[5][0]).toContain('RANK()');
    });
  });
});
