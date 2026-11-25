import { type UUID } from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  UserSearchRepository,
  type UserSearchCriteria,
  type UserSearchRow,
} from '../../domain/abstract/users/user-search.js';
import { SearchUsers } from './search-users.js';

const ME = '11111111-1111-4111-8111-111111111111' as UUID;

function row(i: number): UserSearchRow {
  return {
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` as UUID,
    firstName: `U${i}`, lastName: null, email: `u${i}@x.com`, roles: [], active: true,
    supervisedTournamentId: null, exactEmailMatch: false,
  };
}

class FakeSearch extends UserSearchRepository {
  calls: { criteria: UserSearchCriteria; limit: number }[] = [];
  constructor(private readonly available: number) { super(); }
  async search(criteria: UserSearchCriteria, limit: number) {
    this.calls.push({ criteria, limit });
    return Array.from({ length: Math.min(limit, this.available) }, (_, i) => row(i));
  }
}

describe('SearchUsers', () => {
  it('SADMIN busca en modo full y excluye al propio usuario', async () => {
    const repo = new FakeSearch(3);
    const result = await new SearchUsers(repo).execute({ userId: ME, roles: ['SADMIN'] }, { text: ' ana ', limit: 20 });
    expect(result.mode).toBe('full');
    expect(repo.calls[0]).toEqual({ criteria: { text: 'ana', mode: 'full', excludeUserId: ME }, limit: 21 });
    expect(result).toMatchObject({ limit: 20, hasMore: false });
    expect(result.items).toHaveLength(3);
  });

  it('un SADMIN que también es ADMIN busca en modo full', async () => {
    const repo = new FakeSearch(0);
    const result = await new SearchUsers(repo).execute({ userId: ME, roles: ['ADMIN', 'SADMIN'] }, { text: 'ana', limit: 5 });
    expect(result.mode).toBe('full');
  });

  it('ADMIN busca en modo restricted y el limit se recorta a 10', async () => {
    const repo = new FakeSearch(50);
    const result = await new SearchUsers(repo).execute({ userId: ME, roles: ['ADMIN'] }, { text: 'ana', limit: 20 });
    expect(result.mode).toBe('restricted');
    expect(repo.calls[0]).toEqual({ criteria: { text: 'ana', mode: 'restricted', excludeUserId: ME }, limit: 11 });
    expect(result.items).toHaveLength(10);
    expect(result).toMatchObject({ limit: 10, hasMore: true });
  });

  it('hayMas es false cuando vuelven exactamente limit filas', async () => {
    const repo = new FakeSearch(5);
    const result = await new SearchUsers(repo).execute({ userId: ME, roles: ['ADMIN'] }, { text: 'ana', limit: 5 });
    expect(result.items).toHaveLength(5);
    expect(result.hasMore).toBe(false);
  });
});
