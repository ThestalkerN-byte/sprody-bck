import { describe, expect, it, vi } from 'vitest';
import {
  PredictionClosedError,
  PredictionRejectedError,
  TournamentNotFoundError,
} from '../../application/tournaments/errors.js';
import { PgPredictionRepository } from './pg-prediction.repository.js';

const T = '88888888-8888-4888-8888-888888888888';
const U = '22222222-2222-4222-8222-222222222222';
const M = '33333333-3333-4333-8333-333333333333';
const P = '77777777-7777-4777-8777-777777777777';
const NOW = new Date('2026-11-25T12:00:00Z');

function txRepo() {
  const client = { query: vi.fn() };
  const db = {
    query: vi.fn(),
    withTransaction: vi.fn(async (op: (c: typeof client) => unknown) => op(client)),
  };
  return { repo: new PgPredictionRepository(db as never), client, db };
}

const cmd = {
  tournamentId: T as never,
  userId: U as never,
  loadedBy: U as never,
  predictions: [{ matchId: M as never, home: 2, away: 1 }],
};

const snapshotRow = { id: M, estado: 'pendiente', fecha: null, fecha_limite_pronosticos: null, ahora: NOW };

describe('PgPredictionRepository.save', () => {
  it('primero el lock del torneo; partidos acotados al torneo; guardia antes de escribir', async () => {
    const { repo, client } = txRepo();
    client.query
      .mockResolvedValueOnce({ rows: [{ id: T }] })
      .mockResolvedValueOnce({ rows: [snapshotRow] });
    const guard = vi.fn(() => {
      throw new PredictionClosedError();
    });
    await expect(repo.save(cmd, guard)).rejects.toBeInstanceOf(PredictionClosedError);
    expect(client.query.mock.calls[0][0]).toContain('FOR NO KEY UPDATE');
    expect(client.query.mock.calls[1][0]).toContain('r.torneo_id = $1');
    expect(client.query.mock.calls[1][0]).toContain('now() AS ahora');
    expect(client.query.mock.calls[1][1]).toEqual([T, [M]]);
    expect(guard.mock.calls[0][0].get(M)).toMatchObject({ status: 'pendiente', now: NOW });
    expect(client.query).toHaveBeenCalledTimes(2);
  });

  it('torneo inexistente: 404 sin consultar partidos', async () => {
    const { repo, client } = txRepo();
    client.query.mockResolvedValueOnce({ rows: [] });
    await expect(repo.save(cmd, vi.fn())).rejects.toBeInstanceOf(TournamentNotFoundError);
    expect(client.query).toHaveBeenCalledTimes(1);
  });

  it('upsert idempotente sin tocar created_at; si es el primero, actualiza el desempate y los puestos', async () => {
    const { repo, client } = txRepo();
    const updatedAt = new Date('2026-11-25T12:00:01Z');
    client.query
      .mockResolvedValueOnce({ rows: [{ id: T }] })
      .mockResolvedValueOnce({ rows: [snapshotRow] })
      .mockResolvedValueOnce({ rows: [{ id: P, creado: true }] })
      .mockResolvedValueOnce({ rows: [{ id: 'pos' }] }) // primer pronóstico cambió
      .mockResolvedValueOnce({ rows: [{ hay: true }] }) // hay partidos jugados
      .mockResolvedValueOnce({ rows: [] }) // recálculo de puestos
      .mockResolvedValueOnce({
        rows: [
          {
            id: P, partido_id: M, marcador_local: 2, marcador_visitante: 1, puntos_obtenidos: null,
            por_supervisor: false, updated_at: updatedAt,
          },
        ],
      });
    const saved = await repo.save(cmd, vi.fn());
    const upsert: string = client.query.mock.calls[2][0];
    expect(upsert).toContain('ON CONFLICT (partido_id, usuario_id) DO UPDATE');
    expect(upsert).not.toMatch(/created_at\s*=/);
    expect(upsert).toContain('IS DISTINCT FROM');
    expect(client.query.mock.calls[2][1]).toEqual([[M], U, U, [2], [1]]);
    expect(client.query.mock.calls[3][0]).toContain('MIN(created_at) FROM pronosticos WHERE id = ANY($3::uuid[])');
    expect(client.query.mock.calls[3][1]).toEqual([T, U, [P]]);
    expect(client.query.mock.calls[4][0]).toContain("pa.estado = 'jugado'");
    expect(client.query.mock.calls[5][0]).toContain('RANK() OVER');
    expect(saved).toEqual([
      { id: P, matchId: M, home: 2, away: 1, points: null, loadedBySupervisor: false, updatedAt, created: true },
    ]);
  });

  it('primer pronóstico sin partidos jugados: no recalcula puestos (todos en 0)', async () => {
    const { repo, client } = txRepo();
    client.query
      .mockResolvedValueOnce({ rows: [{ id: T }] })
      .mockResolvedValueOnce({ rows: [snapshotRow] })
      .mockResolvedValueOnce({ rows: [{ id: P, creado: true }] })
      .mockResolvedValueOnce({ rows: [{ id: 'pos' }] })
      .mockResolvedValueOnce({ rows: [{ hay: false }] })
      .mockResolvedValueOnce({ rows: [] });
    await repo.save(cmd, vi.fn());
    const sqls = client.query.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(sqls.some((q: string) => q.includes('RANK() OVER'))).toBe(false);
  });

  it('edición (no creado): no recalcula puestos', async () => {
    const { repo, client } = txRepo();
    client.query
      .mockResolvedValueOnce({ rows: [{ id: T }] })
      .mockResolvedValueOnce({ rows: [snapshotRow] })
      .mockResolvedValueOnce({ rows: [{ id: P, creado: false }] })
      .mockResolvedValueOnce({ rows: [] });
    await repo.save(cmd, vi.fn());
    expect(client.query).toHaveBeenCalledTimes(4);
    expect(client.query.mock.calls[3][0]).toContain('FROM pronosticos');
  });

  it('un trigger que rechaza (P0001) se traduce a 403', async () => {
    const { repo, client } = txRepo();
    client.query
      .mockResolvedValueOnce({ rows: [{ id: T }] })
      .mockResolvedValueOnce({ rows: [snapshotRow] })
      .mockRejectedValueOnce(Object.assign(new Error('sin rol'), { code: 'P0001' }));
    await expect(repo.save(cmd, vi.fn())).rejects.toBeInstanceOf(PredictionRejectedError);
  });
});

describe('PgPredictionRepository.listMine', () => {
  it('filtra por el jugador ($2) y el torneo ($1); nunca selecciona email', async () => {
    const { repo, db } = txRepo();
    db.query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
      rows: [{ fecha_limite_pronosticos: null, ahora: NOW }],
    });
    const mine = await repo.listMine(T as never, U as never, 2);
    const [sql, params] = db.query.mock.calls[0];
    expect(params).toEqual([T, U, 2]);
    expect(sql).toContain('pr.usuario_id = $2');
    expect(sql).toContain('r.torneo_id = $1');
    expect(sql).not.toMatch(/email/i);
    expect(mine).toEqual({ rows: [], tournamentDeadline: null, now: NOW });
  });
});
