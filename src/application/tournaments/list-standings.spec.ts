import { randomUUID, type UUID } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Tournament } from '../../domain/tournament/tournament.js';
import { type StandingRow } from '../../domain/standing/standing-ranking.js';
import { NotAllowedToViewStandingsError, TournamentNotFoundError } from './errors.js';
import { ListStandings } from './list-standings.js';

const id = () => randomUUID() as UUID;
const organizer = id();

function tournament(visibility: 'publico' | 'privado', prizePlaces = 1): Tournament {
  return new Tournament(
    id(), organizer, id(), null, 'Copa', 3, 'liga', visibility,
    null, null, null, 'puntos_aciertos_fecha', prizePlaces, null,
  );
}

const row = (position: number): StandingRow => ({
  position,
  user: { id: id(), firstName: 'Ana', lastName: 'Pérez' },
  points: 10 - position,
  exactHits: 1,
  winnerHits: 2,
  evaluated: 3,
});

describe('ListStandings', () => {
  const tournaments = { findById: vi.fn() };
  const supervisors = { isSupervisorOf: vi.fn() };
  const participants = { exists: vi.fn() };
  const standings = { rank: vi.fn() };
  const useCase = new ListStandings(
    tournaments as never,
    supervisors as never,
    participants as never,
    standings as never,
  );
  const base = { page: 1, limit: 20 };
  const jugador = { userId: id(), roles: ['JUGADOR'] };

  beforeEach(() => {
    vi.resetAllMocks();
    supervisors.isSupervisorOf.mockResolvedValue(false);
    participants.exists.mockResolvedValue(false);
    standings.rank.mockResolvedValue({ items: [row(1), row(2)], total: 2, page: 1, limit: 20 });
  });

  it('404 si el torneo no existe', async () => {
    tournaments.findById.mockResolvedValue(null);
    await expect(useCase.execute(null, id(), base)).rejects.toBeInstanceOf(TournamentNotFoundError);
    expect(standings.rank).not.toHaveBeenCalled();
  });

  it('torneo público: anónimo lo ve y la búsqueda no incluye email', async () => {
    const t = tournament('publico');
    tournaments.findById.mockResolvedValue(t);
    await useCase.execute(null, t.id, { ...base, search: '  ana@x.com ' });
    expect(standings.rank).toHaveBeenCalledWith(
      t.id,
      { text: 'ana@x.com', email: undefined },
      { page: 1, limit: 20 },
    );
  });

  it('privado: anónimo y no miembro reciben 403', async () => {
    const t = tournament('privado');
    tournaments.findById.mockResolvedValue(t);
    await expect(useCase.execute(null, t.id, base)).rejects.toBeInstanceOf(NotAllowedToViewStandingsError);
    await expect(useCase.execute(jugador, t.id, base)).rejects.toBeInstanceOf(NotAllowedToViewStandingsError);
    expect(standings.rank).not.toHaveBeenCalled();
  });

  it('privado: participante lo ve sin búsqueda por email', async () => {
    const t = tournament('privado');
    tournaments.findById.mockResolvedValue(t);
    participants.exists.mockResolvedValue(true);
    await useCase.execute(jugador, t.id, { ...base, search: 'ana@x.com' });
    expect(standings.rank.mock.calls[0][1]).toEqual({ text: 'ana@x.com', email: undefined });
  });

  it.each([
    ['SADMIN', { userId: id(), roles: ['SADMIN'] }, false],
    ['organizador', { userId: organizer, roles: ['ADMIN'] }, false],
    ['supervisor', { userId: id(), roles: ['SUPERVISOR'] }, true],
  ])('privado: %s lo ve y busca también por email exacto', async (_name, actor, isSupervisor) => {
    const t = tournament('privado');
    tournaments.findById.mockResolvedValue(t);
    supervisors.isSupervisorOf.mockResolvedValue(isSupervisor);
    await useCase.execute(actor, t.id, { ...base, search: 'ana@x.com' });
    expect(standings.rank.mock.calls[0][1]).toEqual({ text: 'ana@x.com', email: 'ana@x.com' });
  });

  it('búsqueda en blanco no filtra', async () => {
    const t = tournament('publico');
    tournaments.findById.mockResolvedValue(t);
    await useCase.execute(null, t.id, { ...base, search: '   ' });
    expect(standings.rank.mock.calls[0][1]).toEqual({ text: undefined, email: undefined });
  });

  it('recibePremio según puestos_con_premio', async () => {
    const t = tournament('publico', 1);
    tournaments.findById.mockResolvedValue(t);
    const page = await useCase.execute(null, t.id, base);
    expect(page.items.map((i) => i.receivesPrize)).toEqual([true, false]);
    expect(page.total).toBe(2);
  });

  it('público: jugador logueado que no gestiona busca un email exacto y el repositorio no recibe email', async () => {
    const t = tournament('publico');
    tournaments.findById.mockResolvedValue(t);
    participants.exists.mockResolvedValue(true);
    await useCase.execute(jugador, t.id, { ...base, search: 'ana@x.com' });
    expect(standings.rank.mock.calls[0][1]).toEqual({ text: 'ana@x.com', email: undefined });
  });

  it('privado: usuario con cambio de contraseña pendiente (el guard @OptionalAuth lo deja anónimo) recibe 403', async () => {
    // JwtAuthGuard no carga request.auth para ese usuario en rutas @OptionalAuth
    // (ver jwt-auth.guard.spec.ts), así que el caso de uso lo recibe como actor null.
    const t = tournament('privado');
    tournaments.findById.mockResolvedValue(t);
    await expect(useCase.execute(null, t.id, base)).rejects.toBeInstanceOf(NotAllowedToViewStandingsError);
    expect(standings.rank).not.toHaveBeenCalled();
  });

  it('empate en el corte de premios: todos los empatados en el último puesto premiado cobran', async () => {
    const t = tournament('publico', 3);
    tournaments.findById.mockResolvedValue(t);
    standings.rank.mockResolvedValue({
      items: [row(1), row(2), row(3), row(3), row(5)],
      total: 5,
      page: 1,
      limit: 20,
    });
    const page = await useCase.execute(null, t.id, base);
    expect(page.items.map((i) => i.receivesPrize)).toEqual([true, true, true, true, false]);
  });
});
