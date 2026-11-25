import { describe, expect, it, vi } from 'vitest';
import {
  MatchNotFoundError,
  ResultNotAllowedError,
} from '../../application/tournaments/errors.js';
import { PgMatchResultRepository } from './pg-match-result.repository.js';

const T = '88888888-8888-4888-8888-888888888888';
const M = '33333333-3333-4333-8333-333333333333';
const U = '22222222-2222-4222-8222-222222222222';
const NOW = new Date('2026-11-25T12:00:00Z');
const A = '44444444-4444-4444-8444-444444444444';
const B = '55555555-5555-4555-8555-555555555555';

const matchView = {
  id: M, ronda: 1, fecha: null, estado: 'jugado', marcador_local: 2, marcador_visitante: 1,
  local_id: A, local_nombre: 'A', visitante_id: B, visitante_nombre: 'B',
};

function txRepo() {
  const client = { query: vi.fn() };
  const db = {
    query: vi.fn(),
    withTransaction: vi.fn(async (op: (c: typeof client) => unknown) => op(client)),
  };
  return { repo: new PgMatchResultRepository(db as never), client };
}

const cmd = { tournamentId: T as never, matchId: M as never, score: { home: 2, away: 1 }, recordedBy: U as never };

describe('PgMatchResultRepository.record', () => {
  it('lock del torneo y luego el partido FOR UPDATE acotado al torneo; la guardia decide', async () => {
    const { repo, client } = txRepo();
    client.query
      .mockResolvedValueOnce({ rows: [{ id: T }] })
      .mockResolvedValueOnce({ rows: [] });
    const guard = vi.fn(() => {
      throw new MatchNotFoundError();
    });
    await expect(repo.record(cmd, guard)).rejects.toBeInstanceOf(MatchNotFoundError);
    expect(client.query.mock.calls[0][0]).toContain('FOR NO KEY UPDATE');
    expect(client.query.mock.calls[1][0]).toContain('FOR UPDATE OF p');
    expect(client.query.mock.calls[1][0]).toContain('r.torneo_id = $1');
    expect(guard).toHaveBeenCalledWith(null);
  });

  it('antes del inicio: la guardia corta sin escribir', async () => {
    const { repo, client } = txRepo();
    client.query.mockResolvedValueOnce({ rows: [{ id: T }] }).mockResolvedValueOnce({
      rows: [{ id: M, estado: 'pendiente', fecha: new Date('2099-01-01'), marcador_local: null, marcador_visitante: null, ahora: NOW }],
    });
    const guard = vi.fn(() => {
      throw new ResultNotAllowedError();
    });
    await expect(repo.record(cmd, guard)).rejects.toBeInstanceOf(ResultNotAllowedError);
    expect(client.query).toHaveBeenCalledTimes(2);
  });

  it('puntúa con la regla del dominio, guarda auditoría y recalcula todo el torneo', async () => {
    const { repo, client } = txRepo();
    client.query
      .mockResolvedValueOnce({ rows: [{ id: T }] })
      .mockResolvedValueOnce({
        rows: [{ id: M, estado: 'pendiente', fecha: null, marcador_local: null, marcador_visitante: null, ahora: NOW }],
      })
      .mockResolvedValueOnce({
        rows: [
          { id: 'p-exacto', marcador_local: 2, marcador_visitante: 1 },
          { id: 'p-ganador', marcador_local: 1, marcador_visitante: 0 },
          { id: 'p-falla', marcador_local: 0, marcador_visitante: 0 },
        ],
      })
      .mockResolvedValueOnce({ rows: [] }) // UPDATE partidos
      .mockResolvedValueOnce({
        rows: [
          { codigo: 'resultado_exacto', puntos: 5 },
          { codigo: 'acierto_ganador', puntos: 2 },
        ],
      })
      .mockResolvedValueOnce({ rows: [] }) // UPDATE pronosticos
      .mockResolvedValueOnce({ rows: [{ id: 'a' }, { id: 'b' }] }) // totales
      .mockResolvedValueOnce({ rows: [{ id: 'b' }, { id: 'c' }] }) // puestos
      .mockResolvedValueOnce({ rows: [matchView] });
    const summary = await repo.record(cmd, vi.fn());

    expect(client.query.mock.calls[3][0]).toContain("estado = 'jugado'");
    expect(client.query.mock.calls[3][0]).toContain('resultado_cargado_por = $4');
    expect(client.query.mock.calls[3][1]).toEqual([M, 2, 1, U]);
    expect(client.query.mock.calls[5][1]).toEqual([['p-exacto', 'p-ganador', 'p-falla'], [5, 2, 0]]);
    expect(client.query.mock.calls[6][0]).toContain('INSERT INTO posiciones');
    expect(client.query.mock.calls[6][1]).toEqual([T, null]);
    expect(client.query.mock.calls[7][0]).toContain('RANK() OVER');
    expect(summary).toMatchObject({ evaluatedPredictions: 3, updatedStandings: 3, correction: false });
  });

  it('mismo marcador ya cargado: idempotente, no escribe ni recalcula', async () => {
    const { repo, client } = txRepo();
    client.query
      .mockResolvedValueOnce({ rows: [{ id: T }] })
      .mockResolvedValueOnce({
        rows: [{ id: M, estado: 'jugado', fecha: null, marcador_local: 2, marcador_visitante: 1, ahora: NOW }],
      })
      .mockResolvedValueOnce({ rows: [{ id: 'p1', marcador_local: 2, marcador_visitante: 1 }] })
      .mockResolvedValueOnce({ rows: [matchView] });
    const summary = await repo.record(cmd, vi.fn());
    expect(client.query).toHaveBeenCalledTimes(4);
    expect(summary).toMatchObject({ evaluatedPredictions: 1, updatedStandings: 0, correction: false });
  });
});
