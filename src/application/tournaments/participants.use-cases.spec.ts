import { randomUUID, type UUID } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Tournament } from '../../domain/tournament/tournament.js';
import {
  CannotRemoveOrganizerError,
  NotAllowedToManageTournamentError,
  NotTournamentOrganizerError,
  ParticipantNotFoundError,
  TournamentFinishedError,
  TournamentNotFoundError,
} from './errors.js';
import { FinishTournament } from './finish-tournament.js';
import { JoinTournament } from './join-tournament.js';
import { ListParticipants } from './list-participants.js';
import { LeaveTournament, RemoveParticipant } from './remove-participant.js';

const id = () => randomUUID() as UUID;
const organizer = id();

function tournament(status: 'activo' | 'finalizado' = 'activo'): Tournament {
  return new Tournament(
    id(), organizer, id(), null, 'Copa', 3, 'liga', 'publico',
    null, null, null, 'puntos_aciertos_fecha', 1, null, null, status,
  );
}

const org = { userId: organizer, roles: ['ADMIN'] };
const sadmin = { userId: id(), roles: ['SADMIN'] };
const jugador = { userId: id(), roles: ['JUGADOR'] };
const supervisor = { userId: id(), roles: ['SUPERVISOR'] };

describe('ListParticipants', () => {
  const tournaments = { findById: vi.fn() };
  const supervisors = { isSupervisorOf: vi.fn() };
  const listing = { list: vi.fn() };
  const useCase = new ListParticipants(tournaments as never, supervisors as never, listing as never);
  let t: Tournament;

  beforeEach(() => {
    vi.resetAllMocks();
    t = tournament();
    tournaments.findById.mockResolvedValue(t);
    supervisors.isSupervisorOf.mockImplementation(async (_t, u) => u === supervisor.userId);
    listing.list.mockResolvedValue({ items: [], total: 0, page: 1, limit: 20 });
  });

  it('404 si el torneo no existe', async () => {
    tournaments.findById.mockResolvedValue(null);
    await expect(useCase.execute(org, t.id, { page: 1, limit: 20 })).rejects.toBeInstanceOf(TournamentNotFoundError);
  });

  it('403 para un participante o un usuario sin relación (los datos incluyen emails)', async () => {
    await expect(useCase.execute(jugador, t.id, { page: 1, limit: 20 })).rejects.toBeInstanceOf(
      NotAllowedToManageTournamentError,
    );
    expect(listing.list).not.toHaveBeenCalled();
  });

  it('SADMIN, organizador y supervisor del torneo listan', async () => {
    for (const actor of [org, sadmin, supervisor]) {
      await expect(useCase.execute(actor, t.id, { page: 1, limit: 20 })).resolves.toBeDefined();
    }
    expect(listing.list).toHaveBeenCalledTimes(3);
  });

  it('recorta la búsqueda y una en blanco no filtra', async () => {
    await useCase.execute(org, t.id, { page: 2, limit: 10, search: '  ana@ ' });
    await useCase.execute(org, t.id, { page: 1, limit: 10, search: '   ' });
    expect(listing.list.mock.calls[0]).toEqual([t.id, { text: 'ana@' }, { page: 2, limit: 10 }]);
    expect(listing.list.mock.calls[1][1]).toEqual({ text: undefined });
  });
});

describe('RemoveParticipant y LeaveTournament', () => {
  const tournaments = { findById: vi.fn() };
  const participants = { remove: vi.fn() };
  const remove = new RemoveParticipant(tournaments as never, participants as never);
  const leave = new LeaveTournament(tournaments as never, participants as never);
  let t: Tournament;

  beforeEach(() => {
    vi.resetAllMocks();
    t = tournament();
    tournaments.findById.mockResolvedValue(t);
    participants.remove.mockResolvedValue(true);
  });

  it('baja: 404 si el torneo no existe y 403 para supervisor o jugador', async () => {
    tournaments.findById.mockResolvedValue(null);
    await expect(remove.execute(org, t.id, jugador.userId)).rejects.toBeInstanceOf(TournamentNotFoundError);
    tournaments.findById.mockResolvedValue(t);
    await expect(remove.execute(supervisor, t.id, jugador.userId)).rejects.toBeInstanceOf(NotTournamentOrganizerError);
    await expect(remove.execute(jugador, t.id, jugador.userId)).rejects.toBeInstanceOf(NotTournamentOrganizerError);
    expect(participants.remove).not.toHaveBeenCalled();
  });

  it('baja: el organizador no se puede dar de baja (409) y 404 si no participaba', async () => {
    await expect(remove.execute(sadmin, t.id, organizer)).rejects.toBeInstanceOf(CannotRemoveOrganizerError);
    participants.remove.mockResolvedValue(false);
    await expect(remove.execute(org, t.id, jugador.userId)).rejects.toBeInstanceOf(ParticipantNotFoundError);
  });

  it('baja: organizador y SADMIN pueden, sin la restricción del primer partido, y queda como expulsión', async () => {
    await remove.execute(org, t.id, jugador.userId);
    expect(participants.remove).toHaveBeenCalledWith(t.id, jugador.userId, {
      onlyBeforeFirstPlayedMatch: false,
      expelledBy: org.userId,
    });
    await remove.execute(sadmin, t.id, jugador.userId);
    expect(participants.remove).toHaveBeenCalledWith(t.id, jugador.userId, {
      onlyBeforeFirstPlayedMatch: false,
      expelledBy: sadmin.userId,
    });
  });

  it('abandono: usa el usuario del token, solo antes del primer partido; el organizador no puede', async () => {
    await leave.execute(jugador, t.id);
    // El abandono propio no es una expulsión: puede volver a unirse.
    expect(participants.remove).toHaveBeenCalledWith(t.id, jugador.userId, {
      onlyBeforeFirstPlayedMatch: true,
      expelledBy: null,
    });
    await expect(leave.execute(org, t.id)).rejects.toBeInstanceOf(CannotRemoveOrganizerError);
    participants.remove.mockResolvedValue(false);
    await expect(leave.execute(jugador, t.id)).rejects.toBeInstanceOf(ParticipantNotFoundError);
  });

  it('torneo finalizado: baja y abandono responden 409', async () => {
    tournaments.findById.mockResolvedValue(tournament('finalizado'));
    await expect(remove.execute(org, t.id, jugador.userId)).rejects.toBeInstanceOf(TournamentFinishedError);
    await expect(leave.execute(jugador, t.id)).rejects.toBeInstanceOf(TournamentFinishedError);
    expect(participants.remove).not.toHaveBeenCalled();
  });
});

describe('FinishTournament', () => {
  const tournaments = { findById: vi.fn(), finish: vi.fn() };
  const useCase = new FinishTournament(tournaments as never);

  beforeEach(() => vi.resetAllMocks());

  it('solo organizador o SADMIN; 404 si no existe', async () => {
    const t = tournament();
    tournaments.findById.mockResolvedValue(t);
    await expect(useCase.execute(supervisor, t.id)).rejects.toBeInstanceOf(NotTournamentOrganizerError);
    await useCase.execute(org, t.id);
    await useCase.execute(sadmin, t.id);
    expect(tournaments.finish).toHaveBeenCalledTimes(2);
    tournaments.findById.mockResolvedValue(null);
    await expect(useCase.execute(org, t.id)).rejects.toBeInstanceOf(TournamentNotFoundError);
  });
});

describe('JoinTournament con torneo finalizado', () => {
  it('no se puede entrar ni pedir ingreso (409)', async () => {
    const t = tournament('finalizado');
    const participants = { exists: vi.fn(), add: vi.fn() };
    const join = new JoinTournament(
      { findById: vi.fn().mockResolvedValue(t) } as never,
      participants as never,
      { findPending: vi.fn(), insert: vi.fn() } as never,
      { now: () => new Date() } as never,
    );
    await expect(join.execute({ userId: jugador.userId, tournamentId: t.id })).rejects.toBeInstanceOf(
      TournamentFinishedError,
    );
    expect(participants.add).not.toHaveBeenCalled();
  });
});
