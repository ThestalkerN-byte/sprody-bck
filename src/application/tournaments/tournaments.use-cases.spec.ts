import { randomUUID, type UUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { JoinRequestRepository } from '../../domain/tournament-join-request/join-request.repository.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { type JoinRequestStatus } from '../../domain/tournament-join-request/iTournamentJoinRequest.js';
import { TournamentJoinRequest } from '../../domain/tournament-join-request/tournamentJoinRequest.js';
import { Tournament } from '../../domain/tournament/tournament.js';
import { type TournamentVisibility } from '../../domain/tournament/iTournament.js';
import { TournamentParticipant } from '../../domain/tournament-participant/tournamentParticipant.js';
import {
  AlreadyParticipantError,
  JoinRequestAlreadyPendingError,
  JoinRequestAlreadyResolvedError,
  JoinRequestNotFoundError,
  InvitationLinkNotFoundError,
  NotAllowedToManageTournamentError,
  NotTournamentOrganizerError,
  TournamentNotFoundError,
  TournamentNotPrivateError,
} from './errors.js';
import { GenerateInvitationLink } from './generate-invitation-link.js';
import { ResolveInvitationLink } from './resolve-invitation-link.js';
import { TokenIssuer } from '../../domain/auth/token-issuer.js';
import { JoinTournament } from './join-tournament.js';
import { ListJoinRequests } from './list-join-requests.js';
import { ResolveJoinRequest } from './resolve-join-request.js';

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
    this.items.set(tournamentId, new Tournament(
      t.id, t.organizerId, t.sportId, t.templateId, t.name, t.roundCount, t.format, t.visibility,
      t.city, t.venue, t.predictionDeadline, t.tieBreakCriterion, t.prizePlaces, token,
    ));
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
}

class MemSupervisors extends TournamentSupervisorRepository {
  pairs: Array<[UUID, UUID]> = [];
  async isSupervisorOf(t: UUID, u: UUID) {
    return this.pairs.some(([a, b]) => a === t && b === u);
  }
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
  async listByTournament(t: UUID, status?: JoinRequestStatus) {
    return this.items.filter((r) => r.tournamentId === t && (!status || r.status === status));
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
  let resolve: ResolveJoinRequest;

  beforeEach(() => {
    tournaments = new MemTournaments();
    participants = new MemParticipants();
    supervisors = new MemSupervisors();
    requests = new MemRequests(participants);
    const clock = new FixedClock();
    join = new JoinTournament(tournaments, participants, requests, clock);
    list = new ListJoinRequests(tournaments, supervisors, requests);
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
      await expect(list.execute({ userId: organizer, roles: ['ORGANIZADOR'] }, t.id)).resolves.toEqual([]);
      await expect(list.execute({ userId: sup, roles: ['SUPERVISOR'] }, t.id)).resolves.toEqual([]);
      await expect(list.execute({ userId: id(), roles: ['SADMIN'] }, t.id)).resolves.toEqual([]);
    });

    it('rechaza supervisor de otro torneo y jugador', async () => {
      const other = id();
      const sup = id();
      supervisors.pairs.push([other, sup]);
      await expect(list.execute({ userId: sup, roles: ['SUPERVISOR'] }, t.id)).rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
      await expect(list.execute({ userId: id(), roles: ['JUGADOR'] }, t.id)).rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
    });

    it('lista filtrando por estado', async () => {
      await join.execute({ userId: id(), tournamentId: t.id });
      const actor = { userId: organizer, roles: ['ORGANIZADOR'] };
      expect(await list.execute(actor, t.id, 'pendiente')).toHaveLength(1);
      expect(await list.execute(actor, t.id, 'aceptada')).toHaveLength(0);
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
});
