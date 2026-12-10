import { randomUUID, type UUID } from 'crypto';
import {
  ScoringTemplateRepository,
  type ScoringTemplateListing,
  type VisibleTemplatesCriteria,
} from '../../domain/scoring-template/scoring-template.repository.js';
import { ScoringTemplate } from '../../domain/scoring-template/scoringTemplate.js';
import { Sport } from '../../domain/sport/sport.js';
import { SportRepository } from '../../domain/sport/sport.repository.js';
import { ListScoringTemplates } from './list-scoring-templates.js';
import { ListSports } from './list-sports.js';

const id = (): UUID => randomUUID();

/** Imita el filtro del SQL: sistema + propias, o todas con `all`. */
class MemTemplates extends ScoringTemplateRepository {
  items: ScoringTemplateListing[] = [];
  calls: VisibleTemplatesCriteria[] = [];
  async listVisible(c: VisibleTemplatesCriteria) {
    this.calls.push(c);
    return this.items.filter(
      ({ template: t }) =>
        (!c.sportId || t.sportId === c.sportId) &&
        (c.all || t.ownerId === null || t.ownerId === c.viewerId),
    );
  }
}

describe('catálogo', () => {
  const futbol = id();
  const ana = id();
  const beto = id();
  const listing = (ownerId: UUID | null, name: string): ScoringTemplateListing => ({
    template: new ScoringTemplate(id(), futbol, ownerId, name, null, true),
    rules: { exact: 3, winner: 1 },
  });
  let repo: MemTemplates;
  let list: ListScoringTemplates;
  const system = listing(null, 'Clásica');
  const deAna = listing(ana, 'De Ana');
  const deBeto = listing(beto, 'De Beto');

  beforeEach(() => {
    repo = new MemTemplates();
    repo.items = [system, deAna, deBeto];
    list = new ListScoringTemplates(repo);
  });

  it('ADMIN: pide sistema + propias (all = false) y nunca recibe las de otro', async () => {
    const res = await list.execute({ userId: ana, roles: ['ADMIN'] }, { sportId: futbol });
    expect(repo.calls).toEqual([{ sportId: futbol, viewerId: ana, all: false }]);
    expect(res).toEqual([system, deAna]);
  });

  it('ADMIN con más roles sigue sin ver las ajenas', async () => {
    const res = await list.execute({ userId: beto, roles: ['JUGADOR', 'ADMIN'] }, {});
    expect(repo.calls[0].all).toBe(false);
    expect(res).toEqual([system, deBeto]);
  });

  it('SADMIN: todas (all = true)', async () => {
    const res = await list.execute({ userId: id(), roles: ['SADMIN'] }, {});
    expect(repo.calls[0]).toMatchObject({ all: true, sportId: undefined });
    expect(res).toEqual([system, deAna, deBeto]);
  });

  it('ListSports delega en el repositorio', async () => {
    const sports = [new Sport(id(), 'Fútbol', 'goles', true)];
    const repoSports = new (class extends SportRepository {
      async listActive() {
        return sports;
      }
    })();
    await expect(new ListSports(repoSports).execute()).resolves.toBe(sports);
  });
});
