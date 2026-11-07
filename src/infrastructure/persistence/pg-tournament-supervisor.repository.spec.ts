import { describe, expect, it, vi } from 'vitest';
import { AlreadySupervisorError } from '../../application/tournaments/errors.js';
import { TournamentSupervisor } from '../../domain/tournament-supervisor/tournamentSupervisor.js';
import { PgTournamentSupervisorRepository } from './pg-tournament-supervisor.repository.js';

const T = '88888888-8888-4888-8888-888888888888' as never;
const U = '22222222-2222-4222-8222-222222222222' as never;
const AT = new Date('2026-11-07T12:00:00.000Z');

function repoWith(client: { query: ReturnType<typeof vi.fn> }) {
  const db = {
    query: vi.fn(),
    withTransaction: vi.fn(async (op: (c: unknown) => Promise<unknown>) => op(client)),
  };
  return { repo: new PgTournamentSupervisorRepository(db as never), db };
}

describe('PgTournamentSupervisorRepository', () => {
  it('add otorga el rol primero y luego inserta la asignación, en una transacción', async () => {
    const client = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const { repo } = repoWith(client);

    await repo.add(new TournamentSupervisor(T, U, AT));

    expect(client.query).toHaveBeenCalledTimes(2);
    const [roleSql, roleParams] = client.query.mock.calls[0];
    expect(roleSql).toContain('INSERT INTO usuario_roles');
    expect(roleSql).toContain('ON CONFLICT DO NOTHING');
    expect(roleParams).toEqual([U]);
    const [sql, params] = client.query.mock.calls[1];
    expect(sql).toContain('INSERT INTO torneo_supervisores');
    expect(params).toEqual([T, U, AT]);
  });

  it('add traduce la violación de unicidad a AlreadySupervisorError', async () => {
    const client = {
      query: vi.fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockRejectedValueOnce(Object.assign(new Error('dup'), { code: '23505' })),
    };
    const { repo } = repoWith(client);

    await expect(repo.add(new TournamentSupervisor(T, U, AT))).rejects.toBeInstanceOf(AlreadySupervisorError);
  });

  it('add deja pasar otros errores', async () => {
    const client = { query: vi.fn().mockRejectedValue(new Error('boom')) };
    const { repo } = repoWith(client);

    await expect(repo.add(new TournamentSupervisor(T, U, AT))).rejects.toThrow('boom');
  });

  it('findByUserId devuelve la entidad o null', async () => {
    const { repo, db } = repoWith({ query: vi.fn() });
    db.query.mockResolvedValueOnce({ rows: [{ torneo_id: T, usuario_id: U, asignado_en: AT }] });
    db.query.mockResolvedValueOnce({ rows: [] });

    expect(await repo.findByUserId(U)).toEqual(new TournamentSupervisor(T, U, AT));
    expect(await repo.findByUserId(U)).toBeNull();
  });

  it('remove informa por rowCount', async () => {
    const { repo, db } = repoWith({ query: vi.fn() });
    db.query.mockResolvedValueOnce({ rowCount: 1 }).mockResolvedValueOnce({ rowCount: 0 });

    expect(await repo.remove(T, U)).toBe(true);
    expect(await repo.remove(T, U)).toBe(false);
    expect(db.query.mock.calls[0][0]).toContain('DELETE FROM torneo_supervisores');
    expect(db.query.mock.calls[0][1]).toEqual([T, U]);
  });

  it('listByTournament hace JOIN con usuarios, ordena por asignado_en y mapea', async () => {
    const { repo, db } = repoWith({ query: vi.fn() });
    db.query.mockResolvedValueOnce({
      rows: [{ usuario_id: U, email: 'a@b.com', nombre: 'Ana', apellido: null, asignado_en: AT }],
    });

    const list = await repo.listByTournament(T);

    const sql = db.query.mock.calls[0][0] as string;
    expect(sql).toContain('JOIN usuarios');
    expect(sql).toContain('ORDER BY s.asignado_en ASC');
    expect(list).toEqual([{ userId: U, email: 'a@b.com', name: 'Ana', lastName: null, assignedAt: AT }]);
  });
});
