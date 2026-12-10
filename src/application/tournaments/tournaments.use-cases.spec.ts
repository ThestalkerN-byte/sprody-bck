import { randomUUID, type UUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { JoinRequestRepository } from '../../domain/tournament-join-request/join-request.repository.js';
import {
  JoinRequestListingRepository,
  type JoinRequestSearchCriteria,
} from '../../domain/tournament-join-request/join-request-listing.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentJoinRequest } from '../../domain/tournament-join-request/tournamentJoinRequest.js';
import { Tournament } from '../../domain/tournament/tournament.js';
import { type TournamentVisibility } from '../../domain/tournament/iTournament.js';
import { TournamentParticipant } from '../../domain/tournament-participant/tournamentParticipant.js';
import {
  AlreadyParticipantError,
  AlreadySupervisorError,
  OrganizerCannotBeSupervisorError,
  SupervisorNotFoundError,
  SupervisorUserNotFoundError,
  JoinRequestAlreadyPendingError,
  JoinRequestAlreadyResolvedError,
  JoinRequestNotFoundError,
  InvitationLinkNotFoundError,
  NotAllowedToManageTournamentError,
  NotTournamentOrganizerError,
  NotAllowedToCreateTournamentError,
  TournamentFinishedError,
  TournamentLockedError,
  TournamentNotFoundError,
  TournamentNotPrivateError,
} from './errors.js';
import { ValidationFailedError } from '../auth/errors.js';
import { TournamentCatalog } from '../../domain/tournament-join-request/tournament.catalog.js';
import { type TemplateUsabilityFacts } from '../../domain/scoring-template/template-usability.js';
import {
  CURRENT_TEMPLATE_UNAVAILABLE_MESSAGE,
  CURRENT_TEMPLATE_WRONG_SPORT_MESSAGE,
  TEMPLATE_LOCKED_MESSAGE,
  TEMPLATE_UNAVAILABLE_MESSAGE,
  TEMPLATE_WRONG_SPORT_MESSAGE,
} from './template-check.js';
import { CreateTournament } from './create-tournament.js';
import { UpdateTournament } from './update-tournament.js';
import { GenerateInvitationLink } from './generate-invitation-link.js';
import { ResolveInvitationLink } from './resolve-invitation-link.js';
import { TokenIssuer } from '../../domain/auth/token-issuer.js';
import { JoinTournament } from './join-tournament.js';
import { ListJoinRequests } from './list-join-requests.js';
import { ResolveJoinRequest } from './resolve-join-request.js';
import { AssignSupervisor } from './assign-supervisor.js';
import { RemoveSupervisor } from './remove-supervisor.js';
import { ListSupervisors } from './list-supervisors.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import { User } from '../../domain/abstract/users/user.js';
import { TournamentSupervisor } from '../../domain/tournament-supervisor/tournamentSupervisor.js';
import { type SupervisorSummary } from '../../domain/tournament-supervisor/supervisorSummary.js';

import { ListTournaments } from './list-tournaments.js';
import { NotAuthenticatedError } from '../auth/errors.js';
import { NotAllowedToListAllTournamentsError } from './errors.js';
import { type Page, type PageRequest } from '../../domain/shared/pagination.js';
import {
  type TournamentCard,
  type TournamentSearchCriteria,
} from '../../domain/tournament/tournament-search.js';

const now = new Date('2026-10-28T12:00:00.000Z');
const id = (): UUID => randomUUID();

class FixedClock extends Clock {
  now() {
    return now;
  }
}

class MemTournaments extends TournamentRepository {
  items = new Map<UUID, Tournament>();
  async findById(i: UUID) {
    return this.items.get(i) ?? null;
  }
  async findByInvitationToken(token: string) {
    return [...this.items.values()].find((t) => t.invitationToken === token) ?? null;
  }
  async setInvitationToken(tournamentId: UUID, token: string) {
    const t = this.items.get(tournamentId)!;
    this.items.set(tournamentId, t.with({ invitationToken: token }));
  }
  searchCalls: Array<{ criteria: TournamentSearchCriteria; page: PageRequest }> = [];
  searchResult: TournamentCard[] = [];
  async search(criteria: TournamentSearchCriteria, page: PageRequest): Promise<Page<TournamentCard>> {
    this.searchCalls.push({ criteria, page });
    return { items: this.searchResult, total: this.searchResult.length, page: page.page, limit: page.limit };
  }
  usageValue = { participants: false, teams: false, matches: false, playedMatches: false };
  roundChanges: Array<{ from: number; to: number } | null> = [];
  async create(t: Tournament) {
    this.items.set(t.id, t);
  }
  updateOptions: Array<{ templateChanged?: boolean; before?: unknown } | undefined> = [];
  async update(
    t: Tournament,
    rounds: { from: number; to: number } | null,
    options?: { templateChanged?: boolean },
  ) {
    this.items.set(t.id, t);
    this.roundChanges.push(rounds);
    this.updateOptions.push(options);
  }
  async usage() {
    return this.usageValue;
  }
  async finish(tournamentId: UUID) {
    const t = this.items.get(tournamentId);
    if (t) this.items.set(tournamentId, t.with({ status: 'finalizado' }));
  }
}

class FakeCatalog extends TournamentCatalog {
  sports = new Set<UUID>();
  templates = new Map<UUID, TemplateUsabilityFacts>();
  async isSportAvailable(i: UUID) {
    return this.sports.has(i);
  }
  async findTemplate(i: UUID) {
    return this.templates.get(i) ?? null;
  }
  /** Agrega una plantilla y devuelve su id. */
  template(sportId: UUID, ownerId: UUID | null = null, active = true): UUID {
    const i = id();
    this.templates.set(i, { sportId, ownerId, active });
    return i;
  }
}

class FakeTokens extends TokenIssuer {
  n = 0;
  createOpaqueToken() {
    this.n += 1;
    return { token: `tok-${this.n}`, hash: `h-${this.n}` };
  }
  signAccess(): string { throw new Error('no usado'); }
  verifyAccess(): never { throw new Error('no usado'); }
  hashOpaque(t: string) { return t; }
}

class MemParticipants extends TournamentParticipantRepository {
  items: TournamentParticipant[] = [];
  async exists(t: UUID, u: UUID) {
    return this.items.some((p) => p.tournamentId === t && p.userId === u);
  }
  async add(p: TournamentParticipant) {
    this.items.push(p);
  }
  async remove(t: UUID, u: UUID) {
    const before = this.items.length;
    this.items = this.items.filter((p) => !(p.tournamentId === t && p.userId === u));
    return this.items.length < before;
  }
}

class MemSupervisors extends TournamentSupervisorRepository {
  pairs: Array<[UUID, UUID]> = [];
  roles = new Map<UUID, Set<string>>();
  summaries = new Map<UUID, SupervisorSummary>();
  async isSupervisorOf(t: UUID, u: UUID) {
    return this.pairs.some(([a, b]) => a === t && b === u);
  }
  async findByUserId(u: UUID) {
    const p = this.pairs.find(([, b]) => b === u);
    return p ? new TournamentSupervisor(p[0], p[1], now) : null;
  }
  // Igual que el Pg: la asignación y el rol van juntos; si la asignación choca no se otorga el rol.
  async add(s: TournamentSupervisor) {
    if (this.pairs.some(([, b]) => b === s.userId)) throw new AlreadySupervisorError();
    const set = this.roles.get(s.userId) ?? new Set<string>();
    set.add('SUPERVISOR');
    this.roles.set(s.userId, set);
    this.pairs.push([s.tournamentId, s.userId]);
  }
  async remove(t: UUID, u: UUID) {
    const i = this.pairs.findIndex(([a, b]) => a === t && b === u);
    if (i < 0) return false;
    this.pairs.splice(i, 1);
    return true;
  }
  async listByTournament(t: UUID) {
    return this.pairs.filter(([a]) => a === t).map(([, u]) => this.summaries.get(u)!);
  }
}

class MemUsers extends UserRepository {
  items = new Map<UUID, User>();
  async findById(i: UUID) {
    return this.items.get(i) ?? null;
  }
  async findByEmail(): Promise<User | null> { throw new Error('no usado'); }
  async insert(): Promise<User> { throw new Error('no usado'); }
  async updatePassword(): Promise<void> { throw new Error('no usado'); }
  async updateProfile(): Promise<User | null> { throw new Error('no usado'); }
}

function user(i: UUID = id()): User {
  return new User(i, 'Ana', `${i}@x.com`, 'h', true, false, null, 'Paz', null, null, null, null);
}

class MemRequests extends JoinRequestRepository {
  items: TournamentJoinRequest[] = [];
  constructor(private readonly participants: MemParticipants) {
    super();
  }
  async insert(r: TournamentJoinRequest) {
    this.items.push(r);
    return r;
  }
  async findById(i: UUID) {
    return this.items.find((r) => r.id === i) ?? null;
  }
  async findPending(t: UUID, u: UUID) {
    return (
      this.items.find((r) => r.tournamentId === t && r.userId === u && r.status === 'pendiente') ??
      null
    );
  }
  async resolve(i: UUID, status: 'aceptada' | 'rechazada', by: UUID, at: Date) {
    const idx = this.items.findIndex((r) => r.id === i && r.status === 'pendiente');
    if (idx < 0) return null;
    const o = this.items[idx];
    const next = new TournamentJoinRequest(o.id, o.tournamentId, o.userId, status, o.requestedAt, at, by);
    this.items[idx] = next;
    if (status === 'aceptada') {
      await this.participants.add(new TournamentParticipant(o.tournamentId, o.userId, at));
    }
    return next;
  }
}

/** Listado de solicitudes en memoria: filtra por estado, ordena FIFO y registra los criterios. */
class MemRequestListing extends JoinRequestListingRepository {
  calls: { tournamentId: UUID; criteria: JoinRequestSearchCriteria; page: PageRequest }[] = [];
  constructor(private readonly requests: MemRequests) {
    super();
  }
  async list(tournamentId: UUID, criteria: JoinRequestSearchCriteria, page: PageRequest) {
    this.calls.push({ tournamentId, criteria, page });
    const all = this.requests.items
      .filter((r) => r.tournamentId === tournamentId && (!criteria.status || r.status === criteria.status))
      .sort((a, b) => a.requestedAt.getTime() - b.requestedAt.getTime());
    const items = all.slice((page.page - 1) * page.limit, page.page * page.limit).map((r) => ({
      request: r,
      requester: { id: r.userId, firstName: 'Ana', lastName: 'Paz', email: `${r.userId}@x.com` },
    }));
    return { items, total: all.length, page: page.page, limit: page.limit };
  }
}

function tournament(visibility: TournamentVisibility, organizerId: UUID = id()): Tournament {
  return new Tournament(
    id(), organizerId, id(), null, 'Copa', 3, 'liga', visibility,
    null, null, null, 'puntos_aciertos_fecha', 0, null,
  );
}

describe('Casos de uso de torneos', () => {
  let tournaments: MemTournaments;
  let participants: MemParticipants;
  let supervisors: MemSupervisors;
  let requests: MemRequests;
  let join: JoinTournament;
  let list: ListJoinRequests;
  let listing: MemRequestListing;
  let resolve: ResolveJoinRequest;

  beforeEach(() => {
    tournaments = new MemTournaments();
    participants = new MemParticipants();
    supervisors = new MemSupervisors();
    requests = new MemRequests(participants);
    const clock = new FixedClock();
    join = new JoinTournament(tournaments, participants, requests, clock);
    listing = new MemRequestListing(requests);
    list = new ListJoinRequests(tournaments, supervisors, listing);
    resolve = new ResolveJoinRequest(tournaments, supervisors, requests, clock);
  });

  const add = (t: Tournament) => tournaments.items.set(t.id, t);

  describe('JoinTournament', () => {
    it('torneo público: agrega participante', async () => {
      const t = tournament('publico');
      add(t);
      const u = id();
      await expect(join.execute({ userId: u, tournamentId: t.id })).resolves.toEqual({ outcome: 'joined' });
      expect(await participants.exists(t.id, u)).toBe(true);
    });

    it('torneo privado: crea solicitud pendiente', async () => {
      const t = tournament('privado');
      add(t);
      const u = id();
      const res = await join.execute({ userId: u, tournamentId: t.id });
      expect(res.outcome).toBe('requested');
      if (res.outcome === 'requested') {
        expect(res.request.status).toBe('pendiente');
        expect(res.request.requestedAt).toEqual(now);
      }
      expect(await participants.exists(t.id, u)).toBe(false);
    });

    it('falla si el torneo no existe', async () => {
      await expect(join.execute({ userId: id(), tournamentId: id() })).rejects.toBeInstanceOf(TournamentNotFoundError);
    });

    it('falla si ya es participante', async () => {
      const t = tournament('publico');
      add(t);
      const u = id();
      await join.execute({ userId: u, tournamentId: t.id });
      await expect(join.execute({ userId: u, tournamentId: t.id })).rejects.toBeInstanceOf(AlreadyParticipantError);
    });

    it('falla si ya hay solicitud pendiente', async () => {
      const t = tournament('privado');
      add(t);
      const u = id();
      await join.execute({ userId: u, tournamentId: t.id });
      await expect(join.execute({ userId: u, tournamentId: t.id })).rejects.toBeInstanceOf(JoinRequestAlreadyPendingError);
    });
  });

  describe('autorización', () => {
    const q = { page: 1, limit: 10 };
    let t: Tournament;
    let organizer: UUID;
    beforeEach(() => {
      organizer = id();
      t = tournament('privado', organizer);
      add(t);
    });

    it('permite organizador, supervisor del torneo y SADMIN', async () => {
      const sup = id();
      supervisors.pairs.push([t.id, sup]);
      const empty = { items: [], total: 0, page: 1, limit: 10 };
      await expect(list.execute({ userId: organizer, roles: ['ORGANIZADOR'] }, t.id, q)).resolves.toEqual(empty);
      await expect(list.execute({ userId: sup, roles: ['SUPERVISOR'] }, t.id, q)).resolves.toEqual(empty);
      await expect(list.execute({ userId: id(), roles: ['SADMIN'] }, t.id, q)).resolves.toEqual(empty);
    });

    it('rechaza supervisor de otro torneo y jugador', async () => {
      const other = id();
      const sup = id();
      supervisors.pairs.push([other, sup]);
      await expect(list.execute({ userId: sup, roles: ['SUPERVISOR'] }, t.id, q)).rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
      await expect(list.execute({ userId: id(), roles: ['JUGADOR'] }, t.id, q)).rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
      expect(listing.calls).toHaveLength(0);
    });

    it('lista filtrando por estado', async () => {
      await join.execute({ userId: id(), tournamentId: t.id });
      const actor = { userId: organizer, roles: ['ORGANIZADOR'] };
      expect((await list.execute(actor, t.id, { ...q, status: 'pendiente' })).items).toHaveLength(1);
      expect((await list.execute(actor, t.id, { ...q, status: 'aceptada' })).items).toHaveLength(0);
      expect((await list.execute(actor, t.id, q)).total).toBe(1);
    });

    it('sin estado no filtra y pasa página, límite, estado y búsqueda recortada', async () => {
      const actor = { userId: organizer, roles: ['ORGANIZADOR'] };
      await list.execute(actor, t.id, { page: 2, limit: 5 });
      await list.execute(actor, t.id, { page: 1, limit: 10, status: 'rechazada', search: '  juan@  ' });
      await list.execute(actor, t.id, { page: 1, limit: 10, search: '   ' });
      expect(listing.calls[0]).toEqual({ tournamentId: t.id, criteria: { status: undefined, text: undefined }, page: { page: 2, limit: 5 } });
      expect(listing.calls[1].criteria).toEqual({ status: 'rechazada', text: 'juan@' });
      expect(listing.calls[2].criteria).toEqual({ status: undefined, text: undefined });
    });

    it('404 antes de autorizar si el torneo no existe', async () => {
      await expect(list.execute({ userId: id(), roles: ['JUGADOR'] }, id(), q)).rejects.toBeInstanceOf(TournamentNotFoundError);
      expect(listing.calls).toHaveLength(0);
    });

    it('resolver exige permiso sobre el torneo de la solicitud', async () => {
      const u = id();
      const res = await join.execute({ userId: u, tournamentId: t.id });
      if (res.outcome !== 'requested') throw new Error('esperaba requested');
      await expect(
        resolve.execute({ userId: id(), roles: ['JUGADOR'] }, res.request.id, 'aceptada'),
      ).rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
    });
  });

  describe('ResolveJoinRequest', () => {
    let t: Tournament;
    let organizer: UUID;
    let user: UUID;
    let requestId: UUID;
    beforeEach(async () => {
      organizer = id();
      user = id();
      t = tournament('privado', organizer);
      add(t);
      const res = await join.execute({ userId: user, tournamentId: t.id });
      if (res.outcome !== 'requested') throw new Error('esperaba requested');
      requestId = res.request.id;
    });
    const actor = () => ({ userId: organizer, roles: ['ORGANIZADOR'] });

    it('aceptar crea el participante', async () => {
      const r = await resolve.execute(actor(), requestId, 'aceptada');
      expect(r.status).toBe('aceptada');
      expect(r.resolvedBy).toBe(organizer);
      expect(r.resolvedAt).toEqual(now);
      expect(await participants.exists(t.id, user)).toBe(true);
    });

    it('rechazar no crea participante', async () => {
      const r = await resolve.execute(actor(), requestId, 'rechazada');
      expect(r.status).toBe('rechazada');
      expect(await participants.exists(t.id, user)).toBe(false);
    });

    it('resolver dos veces falla', async () => {
      await resolve.execute(actor(), requestId, 'rechazada');
      await expect(resolve.execute(actor(), requestId, 'aceptada')).rejects.toBeInstanceOf(JoinRequestAlreadyResolvedError);
    });

    it('solicitud inexistente falla', async () => {
      await expect(resolve.execute(actor(), id(), 'aceptada')).rejects.toBeInstanceOf(JoinRequestNotFoundError);
    });
  });

  describe('link de invitación', () => {
    let gen: GenerateInvitationLink;
    let resolveLink: ResolveInvitationLink;
    let organizer: UUID;
    let t: Tournament;
    beforeEach(() => {
      gen = new GenerateInvitationLink(tournaments, new FakeTokens());
      resolveLink = new ResolveInvitationLink(tournaments);
      organizer = id();
      t = tournament('privado', organizer);
      add(t);
    });

    it('el organizador genera el link y se guarda', async () => {
      const res = await gen.execute({ userId: organizer, roles: ['ADMIN'] }, t.id);
      expect(res).toEqual({ token: 'tok-1' });
      expect((await tournaments.findById(t.id))?.invitationToken).toBe('tok-1');
    });

    it('SADMIN puede generarlo', async () => {
      await expect(gen.execute({ userId: id(), roles: ['SADMIN'] }, t.id)).resolves.toEqual({ token: 'tok-1' });
    });

    it('un supervisor del torneo NO puede', async () => {
      const sup = id();
      supervisors.pairs.push([t.id, sup]);
      await expect(gen.execute({ userId: sup, roles: ['SUPERVISOR'] }, t.id)).rejects.toBeInstanceOf(NotTournamentOrganizerError);
    });

    it('un ADMIN de otro torneo NO puede', async () => {
      await expect(gen.execute({ userId: id(), roles: ['ADMIN'] }, t.id)).rejects.toBeInstanceOf(NotTournamentOrganizerError);
    });

    it('torneo público falla', async () => {
      const pub = tournament('publico', organizer);
      add(pub);
      await expect(gen.execute({ userId: organizer, roles: ['ADMIN'] }, pub.id)).rejects.toBeInstanceOf(TournamentNotPrivateError);
    });

    it('torneo inexistente falla', async () => {
      await expect(gen.execute({ userId: organizer, roles: ['ADMIN'] }, id())).rejects.toBeInstanceOf(TournamentNotFoundError);
    });

    it('regenerar invalida el link anterior', async () => {
      const actor = { userId: organizer, roles: ['ADMIN'] };
      const first = await gen.execute(actor, t.id);
      const second = await gen.execute(actor, t.id);
      expect(second.token).not.toBe(first.token);
      await expect(resolveLink.execute(first.token)).rejects.toBeInstanceOf(InvitationLinkNotFoundError);
      await expect(resolveLink.execute(second.token)).resolves.toMatchObject({ tournamentId: t.id });
    });

    it('resolver devuelve el torneo y NO crea participante ni solicitud', async () => {
      const { token } = await gen.execute({ userId: organizer, roles: ['ADMIN'] }, t.id);
      await expect(resolveLink.execute(token)).resolves.toEqual({
        tournamentId: t.id, name: 'Copa', visibility: 'privado',
      });
      expect(participants.items).toHaveLength(0);
      expect(requests.items).toHaveLength(0);
    });

    it('token inexistente falla', async () => {
      await expect(resolveLink.execute('nope')).rejects.toBeInstanceOf(InvitationLinkNotFoundError);
    });
  });

  describe('CreateTournament', () => {
    let catalog: FakeCatalog;
    let create: CreateTournament;
    const sportId = id();
    let templateId: UUID;
    const admin = { userId: id(), roles: ['ADMIN'] };
    const base = { name: ' Copa ', sportId, roundCount: 3, format: 'liga', visibility: 'publico' } as const;
    beforeEach(() => {
      catalog = new FakeCatalog();
      catalog.sports.add(sportId);
      templateId = catalog.template(sportId);
      create = new CreateTournament(tournaments, catalog, new FixedClock());
    });

    it('alta pública: organizador = actor, nombre recortado, sin token, defaults', async () => {
      const t = await create.execute(admin, base);
      expect(t).toMatchObject({
        organizerId: admin.userId, name: 'Copa', visibility: 'publico', invitationToken: null,
        templateId: null, tieBreakCriterion: 'puntos_aciertos_fecha', prizePlaces: 0,
      });
      expect(tournaments.items.get(t.id)).toBe(t);
    });

    it('alta privada con plantilla queda sin token', async () => {
      const t = await create.execute(
        { userId: id(), roles: ['SADMIN'] },
        { ...base, visibility: 'privado', templateId },
      );
      expect(t).toMatchObject({ visibility: 'privado', templateId, invitationToken: null });
    });

    it('SUPERVISOR no puede crear', async () => {
      await expect(create.execute({ userId: id(), roles: ['SUPERVISOR'] }, base)).rejects.toBeInstanceOf(
        NotAllowedToCreateTournamentError,
      );
      expect(tournaments.items.size).toBe(0);
    });

    it.each([0, 101])('cantidadRondas %i es 400', async (roundCount) => {
      const err = await create.execute(admin, { ...base, roundCount }).catch((e) => e);
      expect(err).toBeInstanceOf(ValidationFailedError);
      expect(err.errors[0].field).toBe('cantidadRondas');
      expect(tournaments.items.size).toBe(0);
    });

    it('deporte o plantilla no disponibles son 400', async () => {
      const a = await create.execute(admin, { ...base, sportId: id() }).catch((e) => e);
      expect(a.errors).toEqual([{ field: 'deporteId', message: expect.any(String) }]);
      const b = await create.execute(admin, { ...base, templateId: id() }).catch((e) => e);
      expect(b.errors).toEqual([{ field: 'plantillaId', message: expect.any(String) }]);
    });

    it('d25: plantilla de otro organizador es 400 con el mismo mensaje que una inexistente', async () => {
      const ajena = catalog.template(sportId, id());
      const a = await create.execute(admin, { ...base, templateId: ajena }).catch((e) => e);
      const b = await create.execute(admin, { ...base, templateId: id() }).catch((e) => e);
      expect(a).toBeInstanceOf(ValidationFailedError);
      expect(a.errors).toEqual([{ field: 'plantillaId', message: TEMPLATE_UNAVAILABLE_MESSAGE }]);
      expect(a.errors).toEqual(b.errors);
      // Ajena y de otro deporte: tampoco revela el deporte.
      const ajenaOtroDeporte = catalog.template(id(), id());
      const c = await create.execute(admin, { ...base, templateId: ajenaOtroDeporte }).catch((e) => e);
      expect(c.errors).toEqual(b.errors);
      expect(tournaments.items.size).toBe(0);
    });

    it('plantilla inactiva es 400 con el mismo mensaje', async () => {
      const inactiva = catalog.template(sportId, null, false);
      const err = await create.execute(admin, { ...base, templateId: inactiva }).catch((e) => e);
      expect(err.errors).toEqual([{ field: 'plantillaId', message: TEMPLATE_UNAVAILABLE_MESSAGE }]);
    });

    it('plantilla propia del deporte: se crea con ella', async () => {
      const propia = catalog.template(sportId, admin.userId);
      await expect(create.execute(admin, { ...base, templateId: propia })).resolves.toMatchObject({
        templateId: propia,
      });
    });

    it('plantilla de otro deporte es 400; con deporte inválido solo se informa el deporte', async () => {
      const tenis = catalog.template(id());
      const a = await create.execute(admin, { ...base, templateId: tenis }).catch((e) => e);
      expect(a.errors).toEqual([{ field: 'plantillaId', message: TEMPLATE_WRONG_SPORT_MESSAGE }]);
      const b = await create.execute(admin, { ...base, sportId: id(), templateId: tenis }).catch((e) => e);
      expect(b.errors.map((e: { field: string }) => e.field)).toEqual(['deporteId']);
    });

    it('SADMIN que crea: puede usar la suya, no la de un ADMIN', async () => {
      const sadmin = { userId: id(), roles: ['SADMIN'] };
      const suya = catalog.template(sportId, sadmin.userId);
      await expect(create.execute(sadmin, { ...base, templateId: suya })).resolves.toBeDefined();
      const deAdmin = catalog.template(sportId, admin.userId);
      const err = await create.execute(sadmin, { ...base, templateId: deAdmin }).catch((e) => e);
      expect(err.errors).toEqual([{ field: 'plantillaId', message: TEMPLATE_UNAVAILABLE_MESSAGE }]);
    });

    it('nombre vacío y fecha límite pasada son 400', async () => {
      const err = await create
        .execute(admin, { ...base, name: '  ', predictionDeadline: new Date('2026-01-01') })
        .catch((e) => e);
      expect(err.errors.map((e: { field: string }) => e.field)).toEqual(['nombre', 'fechaLimitePronosticos']);
    });

    it('acepta fecha límite futura', async () => {
      const predictionDeadline = new Date('2026-12-01T00:00:00Z');
      await expect(create.execute(admin, { ...base, predictionDeadline })).resolves.toMatchObject({
        predictionDeadline,
      });
    });

    describe('inscripción (costo y alias)', () => {
      const priv = { ...base, visibility: 'privado' } as const;
      const errorsOf = (p: Promise<unknown>) =>
        p.then(
          () => [],
          (e: ValidationFailedError) => e.errors,
        );

      it('privado con costo y alias: los guarda', async () => {
        const t = await create.execute(admin, { ...priv, entryFee: 5000, transferAlias: 'torneo.sprody.mp' });
        expect(t).toMatchObject({ entryFee: 5000, transferAlias: 'torneo.sprody.mp' });
        expect(tournaments.items.get(t.id)).toMatchObject({ entryFee: 5000, transferAlias: 'torneo.sprody.mp' });
      });

      it('sin los campos o con los dos en null queda gratis', async () => {
        await expect(create.execute(admin, priv)).resolves.toMatchObject({ entryFee: null, transferAlias: null });
        await expect(
          create.execute(admin, { ...priv, entryFee: null, transferAlias: null }),
        ).resolves.toMatchObject({ entryFee: null, transferAlias: null });
      });

      it('costo sin alias o alias sin costo es 400 en el que falta', async () => {
        await expect(errorsOf(create.execute(admin, { ...priv, entryFee: 5000 }))).resolves.toEqual([
          { field: 'aliasTransferencia', message: 'Es obligatorio si la inscripción tiene costo' },
        ]);
        await expect(errorsOf(create.execute(admin, { ...priv, transferAlias: 'a.b.c.d' }))).resolves.toEqual([
          { field: 'costoInscripcion', message: 'Es obligatorio si se indica un alias de transferencia' },
        ]);
      });

      it('en un público es 400 "Solo para torneos privados" en cada campo con valor; null no es error', async () => {
        await expect(
          errorsOf(create.execute(admin, { ...base, entryFee: 1000, transferAlias: 'a.b.c.d' })),
        ).resolves.toEqual([
          { field: 'costoInscripcion', message: 'Solo para torneos privados' },
          { field: 'aliasTransferencia', message: 'Solo para torneos privados' },
        ]);
        await expect(
          create.execute(admin, { ...base, entryFee: null, transferAlias: null }),
        ).resolves.toMatchObject({ entryFee: null, transferAlias: null });
      });

      it('formato inválido (defensa en profundidad) sale junto con el error de plantilla', async () => {
        const errors = await errorsOf(
          create.execute(admin, { ...priv, entryFee: 0, transferAlias: 'mi alias', templateId: id() }),
        );
        expect(errors).toEqual(
          expect.arrayContaining([
            { field: 'costoInscripcion', message: 'Debe ser entre 1 y 999.999.999' },
            { field: 'aliasTransferencia', message: expect.stringContaining('CBU/CVU de 22 dígitos') },
            { field: 'plantillaId', message: expect.any(String) },
          ]),
        );
        expect(tournaments.items.size).toBe(0);
      });
    });
  });

  describe('UpdateTournament', () => {
    let catalog: FakeCatalog;
    let update: UpdateTournament;
    let organizer: UUID;
    let t: Tournament;
    beforeEach(() => {
      catalog = new FakeCatalog();
      update = new UpdateTournament(tournaments, catalog, new FixedClock());
      organizer = id();
      t = tournament('privado', organizer).with({ invitationToken: 'tok' });
      add(t);
    });
    const org = () => ({ userId: organizer, roles: ['ADMIN'] });

    it('el organizador edita solo lo enviado', async () => {
      const res = await update.execute(org(), t.id, { name: ' Copa 2027 ', city: 'Rosario' });
      expect(res).toMatchObject({ name: 'Copa 2027', city: 'Rosario', roundCount: 3, format: 'liga' });
      expect(tournaments.items.get(t.id)).toBe(res);
      expect(tournaments.roundChanges).toEqual([null]);
    });

    it('null vacía ciudad', async () => {
      add(t.with({ city: 'Rosario' }));
      await expect(update.execute(org(), t.id, { city: null })).resolves.toMatchObject({ city: null });
    });

    it('otro ADMIN es 403, SADMIN puede, supervisor es 403', async () => {
      await expect(update.execute({ userId: id(), roles: ['ADMIN'] }, t.id, { name: 'X' })).rejects.toBeInstanceOf(
        NotTournamentOrganizerError,
      );
      await expect(update.execute({ userId: id(), roles: ['SADMIN'] }, t.id, { name: 'X' })).resolves.toBeDefined();
      const sup = id();
      supervisors.pairs.push([t.id, sup]);
      await expect(update.execute({ userId: sup, roles: ['SUPERVISOR'] }, t.id, { name: 'X' })).rejects.toBeInstanceOf(
        NotTournamentOrganizerError,
      );
    });

    it('torneo inexistente es 404 y body vacío es 400', async () => {
      await expect(update.execute(org(), id(), { name: 'X' })).rejects.toBeInstanceOf(TournamentNotFoundError);
      await expect(update.execute(org(), t.id, {})).rejects.toBeInstanceOf(ValidationFailedError);
      await expect(update.execute(org(), t.id, { name: undefined })).rejects.toBeInstanceOf(ValidationFailedError);
    });

    it('formato con participantes es 409; con el mismo valor pasa', async () => {
      tournaments.usageValue = { participants: true, teams: false, matches: false, playedMatches: false };
      await expect(update.execute(org(), t.id, { format: 'grupos' })).rejects.toBeInstanceOf(TournamentLockedError);
      await expect(update.execute(org(), t.id, { format: 'liga', name: 'Otro' })).resolves.toMatchObject({ name: 'Otro' });
    });

    it('deporte con equipos es 409; sin uso se valida el catálogo', async () => {
      const sport = id();
      await expect(update.execute(org(), t.id, { sportId: sport })).rejects.toBeInstanceOf(ValidationFailedError);
      catalog.sports.add(sport);
      tournaments.usageValue = { participants: false, teams: true, matches: false, playedMatches: false };
      await expect(update.execute(org(), t.id, { sportId: sport })).rejects.toBeInstanceOf(TournamentLockedError);
      tournaments.usageValue = { participants: false, teams: false, matches: false, playedMatches: false };
      await expect(update.execute(org(), t.id, { sportId: sport })).resolves.toMatchObject({ sportId: sport });
    });

    it('rondas con partidos es 409; mismo valor 200; sin partidos informa el cambio', async () => {
      tournaments.usageValue = { participants: true, teams: true, matches: true, playedMatches: false };
      await expect(update.execute(org(), t.id, { roundCount: 5 })).rejects.toBeInstanceOf(TournamentLockedError);
      await expect(update.execute(org(), t.id, { roundCount: 3, name: 'Otro' })).resolves.toMatchObject({ name: 'Otro' });
      tournaments.usageValue = { participants: true, teams: true, matches: false, playedMatches: false };
      await update.execute(org(), t.id, { roundCount: 5 });
      expect(tournaments.roundChanges.at(-1)).toEqual({ from: 3, to: 5 });
    });

    it('D8: puestos con premio con partidos jugados es 409; sin jugados o mismo valor pasa', async () => {
      tournaments.usageValue = { participants: true, teams: true, matches: true, playedMatches: true };
      await expect(update.execute(org(), t.id, { prizePlaces: t.prizePlaces + 1 })).rejects.toBeInstanceOf(
        TournamentLockedError,
      );
      await expect(
        update.execute(org(), t.id, { prizePlaces: t.prizePlaces, name: 'Otro' }),
      ).resolves.toMatchObject({ name: 'Otro' });
      tournaments.usageValue = { participants: true, teams: true, matches: true, playedMatches: false };
      await expect(update.execute(org(), t.id, { prizePlaces: t.prizePlaces + 1 })).resolves.toMatchObject({
        prizePlaces: t.prizePlaces + 1,
      });
    });

    it('privado a público limpia el token', async () => {
      const res = await update.execute(org(), t.id, { visibility: 'publico' });
      expect(res).toMatchObject({ visibility: 'publico', invitationToken: null });
    });

    it('público a privado no genera token', async () => {
      const pub = tournament('publico', organizer);
      add(pub);
      const res = await update.execute(org(), pub.id, { visibility: 'privado' });
      expect(res).toMatchObject({ visibility: 'privado', invitationToken: null });
    });

    it('privado a privado conserva el token', async () => {
      const res = await update.execute(org(), t.id, { visibility: 'privado' });
      expect(res.invitationToken).toBe('tok');
    });

    it('valida campos igual que el alta', async () => {
      const err = await update.execute(org(), t.id, { roundCount: 0 }).catch((e) => e);
      expect(err.errors[0].field).toBe('cantidadRondas');
    });

    describe('plantillaId (D18)', () => {
      const errorsOf = (p: Promise<unknown>) =>
        p.then(
          () => {
            throw new Error('se esperaba un error');
          },
          (e: { errors?: unknown }) => e.errors,
        );

      it('cambia a una del sistema o propia del deporte y pide re-copiar reglas', async () => {
        const sistema = catalog.template(t.sportId);
        await expect(update.execute(org(), t.id, { templateId: sistema })).resolves.toMatchObject({
          templateId: sistema,
        });
        expect(tournaments.updateOptions.at(-1)).toMatchObject({ templateChanged: true });
        const propia = catalog.template(t.sportId, organizer);
        await expect(update.execute(org(), t.id, { templateId: propia })).resolves.toMatchObject({
          templateId: propia,
        });
      });

      it('d25: ajena es 400 con el mismo mensaje que inexistente', async () => {
        const ajena = catalog.template(t.sportId, id());
        const a = await errorsOf(update.execute(org(), t.id, { templateId: ajena }));
        const b = await errorsOf(update.execute(org(), t.id, { templateId: id() }));
        expect(a).toEqual([{ field: 'plantillaId', message: TEMPLATE_UNAVAILABLE_MESSAGE }]);
        expect(a).toEqual(b);
      });

      it('de otro deporte es 400', async () => {
        const tenis = catalog.template(id());
        await expect(errorsOf(update.execute(org(), t.id, { templateId: tenis }))).resolves.toEqual([
          { field: 'plantillaId', message: TEMPLATE_WRONG_SPORT_MESSAGE },
        ]);
      });

      it('d26: un SADMIN en un torneo ajeno usa la del dueño, no la suya', async () => {
        const sadmin = { userId: id(), roles: ['SADMIN'] };
        const delDueno = catalog.template(t.sportId, organizer);
        await expect(update.execute(sadmin, t.id, { templateId: delDueno })).resolves.toMatchObject({
          templateId: delDueno,
        });
        const delSadmin = catalog.template(t.sportId, sadmin.userId);
        await expect(errorsOf(update.execute(sadmin, t.id, { templateId: delSadmin }))).resolves.toEqual([
          { field: 'plantillaId', message: TEMPLATE_UNAVAILABLE_MESSAGE },
        ]);
      });

      it('con partidos jugados es 409; la misma plantilla es un no-op aunque haya jugados', async () => {
        const actual = catalog.template(t.sportId);
        const conPlantilla = t.with({ templateId: actual });
        add(conPlantilla);
        tournaments.usageValue = { participants: true, teams: true, matches: true, playedMatches: true };
        const otra = catalog.template(t.sportId);
        const err = await update.execute(org(), t.id, { templateId: otra }).catch((e) => e);
        expect(err).toBeInstanceOf(TournamentLockedError);
        expect(err.message).toBe(TEMPLATE_LOCKED_MESSAGE);
        await expect(
          update.execute(org(), t.id, { templateId: actual, name: 'Otro' }),
        ).resolves.toMatchObject({ templateId: actual, name: 'Otro' });
        expect(tournaments.updateOptions.at(-1)).toMatchObject({ templateChanged: false });
      });

      it('null deja el torneo sin plantilla', async () => {
        add(t.with({ templateId: catalog.template(t.sportId) }));
        await expect(update.execute(org(), t.id, { templateId: null })).resolves.toMatchObject({
          templateId: null,
        });
        expect(tournaments.updateOptions.at(-1)).toMatchObject({ templateChanged: true });
      });

      it('cambiar el deporte sin plantillaId con la actual de otro deporte es 400', async () => {
        add(t.with({ templateId: catalog.template(t.sportId) }));
        const tenis = id();
        catalog.sports.add(tenis);
        await expect(errorsOf(update.execute(org(), t.id, { sportId: tenis }))).resolves.toEqual([
          { field: 'plantillaId', message: CURRENT_TEMPLATE_WRONG_SPORT_MESSAGE },
        ]);
        // Con una plantilla del deporte nuevo, o sin plantilla, pasa.
        const deTenis = catalog.template(tenis);
        await expect(
          update.execute(org(), t.id, { sportId: tenis, templateId: deTenis }),
        ).resolves.toMatchObject({ sportId: tenis, templateId: deTenis });
      });

      it('cambiar el deporte con la plantilla actual dada de baja es 400 en plantillaId', async () => {
        const tenis = id();
        catalog.sports.add(tenis);
        add(t.with({ templateId: catalog.template(tenis, null, false) }));
        await expect(errorsOf(update.execute(org(), t.id, { sportId: tenis }))).resolves.toEqual([
          { field: 'plantillaId', message: CURRENT_TEMPLATE_UNAVAILABLE_MESSAGE },
        ]);
        await expect(update.execute(org(), t.id, { sportId: tenis, templateId: null })).resolves.toMatchObject({
          sportId: tenis,
          templateId: null,
        });
      });

      it('cambiar el deporte a uno inválido con plantilla: solo se informa el deporte', async () => {
        const tenisTemplate = catalog.template(id());
        await expect(
          errorsOf(update.execute(org(), t.id, { sportId: id(), templateId: tenisTemplate })),
        ).resolves.toEqual([{ field: 'deporteId', message: expect.any(String) }]);
      });

      it('torneo legado con plantilla de otro deporte: editar solo el nombre pasa', async () => {
        add(t.with({ templateId: catalog.template(id()) }));
        await expect(update.execute(org(), t.id, { name: 'Legado' })).resolves.toMatchObject({
          name: 'Legado',
        });
        expect(tournaments.updateOptions.at(-1)).toMatchObject({ templateChanged: false });
      });
    });

    describe('inscripción (costo y alias)', () => {
      let paid: Tournament;
      beforeEach(() => {
        paid = t.with({ entryFee: 5000, transferAlias: 'torneo.sprody.mp' });
        add(paid);
      });
      const errorsOf = (p: Promise<unknown>) =>
        p.then(
          () => [],
          (e: ValidationFailedError) => e.errors,
        );
      const free = () => {
        add(t);
        return t;
      };
      const ALIAS_REQUIRED = { field: 'aliasTransferencia', message: 'Es obligatorio si la inscripción tiene costo' };
      const FEE_REQUIRED = {
        field: 'costoInscripcion',
        message: 'Es obligatorio si se indica un alias de transferencia',
      };

      it('privado gratis: costo y alias juntos pasa; uno solo es 400 en el otro', async () => {
        free();
        await expect(errorsOf(update.execute(org(), t.id, { entryFee: 3000 }))).resolves.toEqual([ALIAS_REQUIRED]);
        await expect(errorsOf(update.execute(org(), t.id, { transferAlias: 'a.b.c.d' }))).resolves.toEqual([
          FEE_REQUIRED,
        ]);
        await expect(
          update.execute(org(), t.id, { entryFee: 3000, transferAlias: 'a.b.c.d' }),
        ).resolves.toMatchObject({ entryFee: 3000, transferAlias: 'a.b.c.d' });
      });

      it('con costo: cambiar solo el monto o solo el alias conserva el otro', async () => {
        await expect(update.execute(org(), t.id, { entryFee: 8000 })).resolves.toMatchObject({
          entryFee: 8000,
          transferAlias: 'torneo.sprody.mp',
        });
        await expect(update.execute(org(), t.id, { transferAlias: 'nuevo.alias' })).resolves.toMatchObject({
          entryFee: 8000,
          transferAlias: 'nuevo.alias',
        });
      });

      it('d4: costo null pasa a gratis y vacía el alias; con alias enviado es 400', async () => {
        await expect(errorsOf(update.execute(org(), t.id, { entryFee: null, transferAlias: 'x.y.z.w' }))).resolves.toEqual([
          FEE_REQUIRED,
        ]);
        await expect(update.execute(org(), t.id, { entryFee: null })).resolves.toMatchObject({
          entryFee: null,
          transferAlias: null,
        });
      });

      it('borrar solo el alias es 400 en aliasTransferencia', async () => {
        await expect(errorsOf(update.execute(org(), t.id, { transferAlias: null }))).resolves.toEqual([ALIAS_REQUIRED]);
        expect(tournaments.items.get(t.id)).toBe(paid);
      });

      it('d6: pasar a público vacía costo, alias y token', async () => {
        await expect(update.execute(org(), t.id, { visibility: 'publico' })).resolves.toMatchObject({
          visibility: 'publico',
          entryFee: null,
          transferAlias: null,
          invitationToken: null,
        });
      });

      it('d5: a público con costo es 400 en el campo; con costo null o alias null pasa y queda gratis', async () => {
        await expect(
          errorsOf(update.execute(org(), t.id, { visibility: 'publico', entryFee: 5000 })),
        ).resolves.toEqual([{ field: 'costoInscripcion', message: 'Solo para torneos privados' }]);
        await expect(
          update.execute(org(), t.id, { visibility: 'publico', transferAlias: null }),
        ).resolves.toMatchObject({ visibility: 'publico', entryFee: null, transferAlias: null });
        add(paid);
        await expect(
          update.execute(org(), t.id, { visibility: 'publico', entryFee: null }),
        ).resolves.toMatchObject({ visibility: 'publico', entryFee: null, transferAlias: null });
      });

      it('público: costo y alias son 400 en los dos; pasando a privado en el mismo PATCH pasa', async () => {
        const pub = tournament('publico', organizer);
        add(pub);
        await expect(
          errorsOf(update.execute(org(), pub.id, { entryFee: 1000, transferAlias: 'a.b.c.d' })),
        ).resolves.toEqual([
          { field: 'costoInscripcion', message: 'Solo para torneos privados' },
          { field: 'aliasTransferencia', message: 'Solo para torneos privados' },
        ]);
        await expect(update.execute(org(), pub.id, { entryFee: null })).resolves.toMatchObject({ entryFee: null });
        await expect(
          update.execute(org(), pub.id, {
            visibility: 'privado',
            entryFee: 2000,
            transferAlias: '0000003100010000000001',
          }),
        ).resolves.toMatchObject({ visibility: 'privado', entryFee: 2000, transferAlias: '0000003100010000000001' });
      });

      it('d8: se cambia con participantes y jugados, sin consultar usage', async () => {
        tournaments.usageValue = { participants: true, teams: true, matches: true, playedMatches: true };
        const usage = vi.spyOn(tournaments, 'usage');
        await expect(update.execute(org(), t.id, { entryFee: 9000 })).resolves.toMatchObject({ entryFee: 9000 });
        expect(usage).not.toHaveBeenCalled();
      });

      it('los errores de inscripción salen junto con los de plantilla', async () => {
        const errors = await errorsOf(update.execute(org(), t.id, { transferAlias: null, templateId: id() }));
        expect(errors).toEqual(
          expect.arrayContaining([ALIAS_REQUIRED, { field: 'plantillaId', message: expect.any(String) }]),
        );
      });

      it('permiso antes que estado antes que 400', async () => {
        const otro = { userId: id(), roles: ['ADMIN'] };
        add(paid.with({ status: 'finalizado' }));
        await expect(update.execute(otro, t.id, { transferAlias: null })).rejects.toBeInstanceOf(
          NotTournamentOrganizerError,
        );
        await expect(update.execute(org(), t.id, { transferAlias: null })).rejects.toBeInstanceOf(
          TournamentFinishedError,
        );
      });

      it('pasa al repositorio la visibilidad e inscripción leídas antes del lock (409 si cambiaron)', async () => {
        await update.execute(org(), t.id, { visibility: 'publico' });
        expect(tournaments.updateOptions.at(-1)).toEqual({
          templateChanged: false,
          before: { visibility: 'privado', entryFee: 5000, transferAlias: 'torneo.sprody.mp' },
        });
      });
    });
  });

  describe('supervisores', () => {
    let users: MemUsers;
    let assign: AssignSupervisor;
    let remove: RemoveSupervisor;
    let listSup: ListSupervisors;
    let organizer: UUID;
    let t: Tournament;
    const asOrganizer = () => ({ userId: organizer, roles: ['ADMIN'] });

    beforeEach(() => {
      users = new MemUsers();
      assign = new AssignSupervisor(tournaments, supervisors, users, new FixedClock());
      remove = new RemoveSupervisor(tournaments, supervisors);
      listSup = new ListSupervisors(tournaments, supervisors);
      organizer = id();
      t = tournament('privado', organizer);
      add(t);
    });

    const newUser = (): UUID => {
      const u = user();
      users.items.set(u.id, u);
      supervisors.summaries.set(u.id, {
        userId: u.id, email: u.email, name: u.name, lastName: u.lastName, assignedAt: now,
      });
      return u.id;
    };

    it('el organizador asigna y le otorga el rol SUPERVISOR si le falta', async () => {
      const u = newUser();
      supervisors.roles.set(u, new Set(['JUGADOR']));

      const res = await assign.execute(asOrganizer(), t.id, u);

      expect(res).toMatchObject({ userId: u, assignedAt: now });
      expect(await supervisors.isSupervisorOf(t.id, u)).toBe(true);
      expect([...supervisors.roles.get(u)!].sort()).toEqual(['JUGADOR', 'SUPERVISOR']);
    });

    it('el SADMIN asigna en un torneo ajeno', async () => {
      const u = newUser();
      await expect(assign.execute({ userId: id(), roles: ['SADMIN'] }, t.id, u)).resolves.toBeDefined();
    });

    it('rechaza (403) a un ADMIN ajeno y a un SUPERVISOR, sin otorgar el rol', async () => {
      const u = newUser();
      const sup = id();
      supervisors.pairs.push([t.id, sup]);
      await expect(assign.execute({ userId: id(), roles: ['ADMIN'] }, t.id, u))
        .rejects.toBeInstanceOf(NotTournamentOrganizerError);
      await expect(assign.execute({ userId: sup, roles: ['SUPERVISOR'] }, t.id, u))
        .rejects.toBeInstanceOf(NotTournamentOrganizerError);
      expect(supervisors.roles.has(u)).toBe(false);
      expect(await supervisors.findByUserId(u)).toBeNull();
    });

    it('404 si el torneo o el usuario no existen', async () => {
      await expect(assign.execute(asOrganizer(), id(), newUser())).rejects.toBeInstanceOf(TournamentNotFoundError);
      await expect(assign.execute(asOrganizer(), t.id, id())).rejects.toBeInstanceOf(SupervisorUserNotFoundError);
    });

    it('409 si ya supervisa otro torneo o este, y no se otorga el rol', async () => {
      const u = newUser();
      supervisors.pairs.push([id(), u]);
      const otro = await assign.execute(asOrganizer(), t.id, u).catch((e) => e);
      expect(otro).toBeInstanceOf(AlreadySupervisorError);
      expect(otro.message).toContain('otro');
      expect(supervisors.roles.has(u)).toBe(false);

      const v = newUser();
      await assign.execute(asOrganizer(), t.id, v);
      const este = await assign.execute(asOrganizer(), t.id, v).catch((e) => e);
      expect(este).toBeInstanceOf(AlreadySupervisorError);
      expect(este.message).toContain('este');
    });

    it('409 si se asigna al organizador', async () => {
      users.items.set(organizer, user(organizer));
      await expect(assign.execute(asOrganizer(), t.id, organizer))
        .rejects.toBeInstanceOf(OrganizerCannotBeSupervisorError);
      expect(supervisors.roles.has(organizer)).toBe(false);
    });

    it('quitar: organizador y SADMIN ok, no toca los roles', async () => {
      const u = newUser();
      await assign.execute(asOrganizer(), t.id, u);
      await expect(remove.execute(asOrganizer(), t.id, u)).resolves.toBeUndefined();
      expect(await supervisors.isSupervisorOf(t.id, u)).toBe(false);
      expect(supervisors.roles.get(u)!.has('SUPERVISOR')).toBe(true);

      const v = newUser();
      await assign.execute(asOrganizer(), t.id, v);
      await expect(remove.execute({ userId: id(), roles: ['SADMIN'] }, t.id, v)).resolves.toBeUndefined();
    });

    it('quitar: 403 sin permisos, 404 si no era supervisor de ese torneo o no hay torneo', async () => {
      const u = newUser();
      await assign.execute(asOrganizer(), t.id, u);
      await expect(remove.execute({ userId: id(), roles: ['ADMIN'] }, t.id, u))
        .rejects.toBeInstanceOf(NotTournamentOrganizerError);
      await expect(remove.execute({ userId: u, roles: ['SUPERVISOR'] }, t.id, u))
        .rejects.toBeInstanceOf(NotTournamentOrganizerError);
      expect(await supervisors.isSupervisorOf(t.id, u)).toBe(true);

      const other = tournament('privado', organizer);
      add(other);
      await expect(remove.execute(asOrganizer(), other.id, u)).rejects.toBeInstanceOf(SupervisorNotFoundError);
      expect(await supervisors.isSupervisorOf(t.id, u)).toBe(true);
      await expect(remove.execute(asOrganizer(), id(), u)).rejects.toBeInstanceOf(TournamentNotFoundError);
    });

    it('listar: vacía, y 200 para organizador, SADMIN y supervisor del torneo', async () => {
      await expect(listSup.execute(asOrganizer(), t.id)).resolves.toEqual([]);
      const a = newUser();
      const b = newUser();
      await assign.execute(asOrganizer(), t.id, a);
      await assign.execute(asOrganizer(), t.id, b);
      expect((await listSup.execute(asOrganizer(), t.id)).map((x) => x.userId)).toEqual([a, b]);
      await expect(listSup.execute({ userId: a, roles: ['SUPERVISOR'] }, t.id)).resolves.toHaveLength(2);
      await expect(listSup.execute({ userId: id(), roles: ['SADMIN'] }, t.id)).resolves.toHaveLength(2);
    });

    it('listar: 403 a ADMIN ajeno y a supervisor de otro torneo, 404 si no hay torneo', async () => {
      const sup = id();
      supervisors.pairs.push([id(), sup]);
      await expect(listSup.execute({ userId: id(), roles: ['ADMIN'] }, t.id))
        .rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
      await expect(listSup.execute({ userId: sup, roles: ['SUPERVISOR'] }, t.id))
        .rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
      await expect(listSup.execute(asOrganizer(), id())).rejects.toBeInstanceOf(TournamentNotFoundError);
    });
  });
});

describe('ListTournaments', () => {
  let repo: MemTournaments;
  let listTournaments: ListTournaments;
  const jugador = { userId: id(), roles: ['JUGADOR'] };
  const sadmin = { userId: id(), roles: ['SADMIN'] };
  const base = { page: 2, limit: 12 };

  beforeEach(() => {
    repo = new MemTournaments();
    listTournaments = new ListTournaments(repo);
  });

  it('Explorar anónimo no filtra por pertenencia ni visibilidad (incluye privados)', async () => {
    await listTournaments.execute(null, base);
    expect(repo.searchCalls).toEqual([
      {
        criteria: { text: undefined, sportId: undefined, visibility: undefined, memberUserId: undefined },
        page: { page: 2, limit: 12 },
      },
    ]);
  });

  it('Explorar con tipo=privado consulta privados', async () => {
    await listTournaments.execute(null, { ...base, visibility: 'privado' });
    expect(repo.searchCalls[0].criteria.visibility).toBe('privado');
  });

  it('soloMisTorneos usa el actor como miembro', async () => {
    await listTournaments.execute(jugador, { ...base, onlyMine: true });
    expect(repo.searchCalls[0].criteria.memberUserId).toBe(jugador.userId);
  });

  it('soloMisTorneos sin sesión es 401 y no consulta', async () => {
    await expect(listTournaments.execute(null, { ...base, onlyMine: true })).rejects.toBeInstanceOf(
      NotAuthenticatedError,
    );
    expect(repo.searchCalls).toHaveLength(0);
  });

  it('todos=true con SADMIN no restringe pertenencia', async () => {
    await listTournaments.execute(sadmin, { ...base, all: true });
    expect(repo.searchCalls[0].criteria.memberUserId).toBeUndefined();
  });

  it('todos=true sin SADMIN es 403 y sin sesión es 401', async () => {
    await expect(listTournaments.execute(jugador, { ...base, all: true })).rejects.toBeInstanceOf(
      NotAllowedToListAllTournamentsError,
    );
    await expect(listTournaments.execute(null, { ...base, all: true })).rejects.toBeInstanceOf(
      NotAuthenticatedError,
    );
    expect(repo.searchCalls).toHaveLength(0);
  });

  it('todos y soloMisTorneos juntos es 400', async () => {
    await expect(
      listTournaments.execute(sadmin, { ...base, all: true, onlyMine: true }),
    ).rejects.toBeInstanceOf(ValidationFailedError);
  });

  it('una búsqueda en blanco no se envía como filtro y otra se recorta', async () => {
    await listTournaments.execute(null, { ...base, search: '   ' });
    await listTournaments.execute(null, { ...base, search: '  copa ' });
    expect(repo.searchCalls[0].criteria.text).toBeUndefined();
    expect(repo.searchCalls[1].criteria.text).toBe('copa');
  });

  describe('tarjetas completas o reducidas', () => {
    const card = (overrides: Partial<TournamentCard>): TournamentCard => ({
      id: id(),
      organizerId: id(),
      sportId: id(),
      templateId: null,
      templateIsCustom: false,
      name: 'Copa',
      description: 'Grupo de la oficina',
      roundCount: 3,
      format: 'liga',
      visibility: 'privado',
      city: 'Rosario',
      venue: 'Club',
      predictionDeadline: null,
      tieBreakCriterion: 'puntos_aciertos_fecha',
      prizePlaces: 0,
      status: 'activo',
      entryFee: null,
      transferAlias: null,
      sportName: 'Fútbol',
      participantCount: 4,
      viewerIsMember: false,
      ...overrides,
    });

    it('pasa el usuario que mira para calcular la pertenencia', async () => {
      await listTournaments.execute(jugador, base);
      expect(repo.searchCalls[0].criteria.viewerUserId).toBe(jugador.userId);
    });

    it('Explorar: un privado de un no miembro sale reducido (sin organizador ni descripción)', async () => {
      repo.searchResult = [card({})];
      const page = await listTournaments.execute(null, base);
      expect(page.items[0].kind).toBe('restricted');
      expect(page.items[0].card).toEqual({
        id: repo.searchResult[0].id,
        name: 'Copa',
        sportId: repo.searchResult[0].sportId,
        sportName: 'Fútbol',
        visibility: 'privado',
        participantCount: 4,
      });
    });

    it('Explorar: público y privado del que es miembro salen completos', async () => {
      repo.searchResult = [card({ visibility: 'publico' }), card({ viewerIsMember: true })];
      const page = await listTournaments.execute(jugador, base);
      expect(page.items.map((i) => i.kind)).toEqual(['full', 'full']);
    });

    it('d25: el id de una plantilla personalizada solo lo ven su dueño y un SADMIN', async () => {
      const beto = id();
      const custom = id();
      const system = id();
      repo.searchResult = [
        card({ organizerId: beto, visibility: 'publico', templateId: custom, templateIsCustom: true }),
        card({ organizerId: beto, viewerIsMember: true, templateId: custom, templateIsCustom: true }),
        card({ organizerId: beto, visibility: 'publico', templateId: system, templateIsCustom: false }),
      ];
      const templatesFor = async (actor: { userId: UUID; roles: string[] } | null, all = false) =>
        (await listTournaments.execute(actor, { ...base, all })).items.map(
          (i) => (i.card as TournamentCard).templateId,
        );
      const ana = { userId: id(), roles: ['ADMIN'] };
      // Ana (otro ADMIN), un anónimo y un miembro del privado no ven cuál es; la del sistema sí.
      expect(await templatesFor(ana)).toEqual([null, null, system]);
      expect(await templatesFor(null)).toEqual([null, null, system]);
      expect(await templatesFor(jugador)).toEqual([null, null, system]);
      // Beto (el dueño) y un SADMIN, en Explorar o con todos=true, sí.
      expect(await templatesFor({ userId: beto, roles: ['ADMIN'] })).toEqual([custom, custom, system]);
      expect(await templatesFor(sadmin)).toEqual([custom, custom, system]);
      expect(await templatesFor(sadmin, true)).toEqual([custom, custom, system]);
    });

    it('todos=true (SADMIN) devuelve completo el privado que Explorar reduce', async () => {
      repo.searchResult = [card({})];
      const explorar = await listTournaments.execute(null, base);
      const todos = await listTournaments.execute(sadmin, { ...base, all: true });
      expect(explorar.items[0].kind).toBe('restricted');
      expect(todos.items[0]).toEqual({ kind: 'full', card: repo.searchResult[0] });
    });
    it('d7/d11/d16: la tarjeta reducida suma costo y alias solo con sesión (cualquier rol)', async () => {
      repo.searchResult = [card({ entryFee: 5000, transferAlias: 'torneo.sprody.mp' }), card({})];
      const anon = await listTournaments.execute(null, base);
      expect(anon.items.map((i) => i.kind)).toEqual(['restricted', 'restricted']);
      for (const item of anon.items) expect(item.card).not.toHaveProperty('payment');
      for (const actor of [jugador, sadmin, { userId: id(), roles: ['ADMIN'] }, { userId: id(), roles: ['SUPERVISOR'] }]) {
        const page = await listTournaments.execute(actor, base);
        expect(page.items.map((i) => i.kind)).toEqual(['restricted', 'restricted']);
        expect(page.items.map((i) => (i.card as { payment?: unknown }).payment)).toEqual([
          { entryFee: 5000, transferAlias: 'torneo.sprody.mp' },
          { entryFee: null, transferAlias: null },
        ]);
      }
    });

    it('miembro y todos=true reciben la tarjeta completa con costo y alias', async () => {
      repo.searchResult = [card({ viewerIsMember: true, entryFee: 5000, transferAlias: 'torneo.sprody.mp' })];
      const member = await listTournaments.execute(jugador, base);
      expect(member.items[0]).toMatchObject({ kind: 'full', card: { entryFee: 5000, transferAlias: 'torneo.sprody.mp' } });
      repo.searchResult = [card({ entryFee: 5000, transferAlias: 'torneo.sprody.mp' })];
      const all = await listTournaments.execute(sadmin, { ...base, all: true });
      expect(all.items[0]).toMatchObject({ kind: 'full', card: { entryFee: 5000, transferAlias: 'torneo.sprody.mp' } });
    });
  });
});
