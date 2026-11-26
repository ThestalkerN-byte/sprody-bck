import { type UUID } from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  UserSearchRepository,
  type FullUserSearchRow,
  type RestrictedUserSearchRow,
  type UserSearchCriteria,
} from '../../domain/abstract/users/user-search.js';
import { UserSearchAudit, type UserSearchAuditEntry } from '../../domain/abstract/users/user-search-audit.js';
import { SearchUsers } from './search-users.js';

const ME = '11111111-1111-4111-8111-111111111111' as UUID;
const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` as UUID;

class FakeSearch extends UserSearchRepository {
  calls: { mode: 'full' | 'restricted'; criteria: UserSearchCriteria; limit: number }[] = [];
  constructor(private readonly available: number) { super(); }
  async searchFull(criteria: UserSearchCriteria, limit: number): Promise<FullUserSearchRow[]> {
    this.calls.push({ mode: 'full', criteria, limit });
    return Array.from({ length: Math.min(limit, this.available) }, (_, i) => ({
      id: id(i), firstName: `U${i}`, lastName: null, email: `u${i}@x.com`, roles: [], active: true,
      supervisedTournamentId: null,
    }));
  }
  async searchRestricted(criteria: UserSearchCriteria, limit: number): Promise<RestrictedUserSearchRow[]> {
    this.calls.push({ mode: 'restricted', criteria, limit });
    return Array.from({ length: Math.min(limit, this.available) }, (_, i) => ({
      id: id(i), firstName: `U${i}`, lastName: null, email: null,
    }));
  }
}

class FakeAudit extends UserSearchAudit {
  entries: UserSearchAuditEntry[] = [];
  record(entry: UserSearchAuditEntry): void { this.entries.push(entry); }
}

describe('SearchUsers', () => {
  it('SADMIN busca en modo full, excluye al propio usuario y no se audita', async () => {
    const repo = new FakeSearch(3);
    const audit = new FakeAudit();
    const result = await new SearchUsers(repo, audit).execute({ userId: ME, roles: ['SADMIN'] }, { text: ' ana ', limit: 20 });
    expect(result.mode).toBe('full');
    expect(repo.calls[0]).toEqual({ mode: 'full', criteria: { text: 'ana', excludeUserId: ME }, limit: 21 });
    expect(result).toMatchObject({ limit: 20, hasMore: false });
    expect(result.items).toHaveLength(3);
    expect(audit.entries).toEqual([]);
  });

  it('un SADMIN que también es ADMIN busca en modo full', async () => {
    const repo = new FakeSearch(0);
    const result = await new SearchUsers(repo, new FakeAudit()).execute({ userId: ME, roles: ['ADMIN', 'SADMIN'] }, { text: 'ana', limit: 5 });
    expect(result.mode).toBe('full');
  });

  it('ADMIN busca en modo restricted, el limit se recorta a 10 y se audita sin el texto', async () => {
    const repo = new FakeSearch(50);
    const audit = new FakeAudit();
    const result = await new SearchUsers(repo, audit).execute({ userId: ME, roles: ['ADMIN'] }, { text: ' ana@x.com ', limit: 20 });
    expect(result.mode).toBe('restricted');
    expect(repo.calls[0]).toEqual({ mode: 'restricted', criteria: { text: 'ana@x.com', excludeUserId: ME }, limit: 11 });
    expect(result.items).toHaveLength(10);
    expect(result).toMatchObject({ limit: 10, hasMore: true });
    expect(audit.entries).toEqual([
      { userId: ME, mode: 'restricted', textLength: 9, resultCount: 10, hasMore: true },
    ]);
    expect(JSON.stringify(audit.entries)).not.toContain('ana');
  });

  it('hayMas es false cuando vuelven exactamente limit filas', async () => {
    const repo = new FakeSearch(5);
    const result = await new SearchUsers(repo, new FakeAudit()).execute({ userId: ME, roles: ['ADMIN'] }, { text: 'ana', limit: 5 });
    expect(result.items).toHaveLength(5);
    expect(result.hasMore).toBe(false);
  });
});
