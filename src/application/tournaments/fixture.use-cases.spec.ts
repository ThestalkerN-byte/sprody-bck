import { randomUUID, type UUID } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Tournament } from '../../domain/tournament/tournament.js';
import { type FixtureMatch } from '../../domain/match/fixture.js';
import { ValidationFailedError } from '../auth/errors.js';
import { AddTournamentTeam } from './add-tournament-team.js';
import { CreateMatch } from './create-match.js';
import {
  NotAllowedToManageTournamentError,
  NotAllowedToViewTournamentError,
  RoundNotFoundError,
  TournamentNotFoundError,
} from './errors.js';
import { ListMatches } from './list-matches.js';
import { ListTournamentTeams } from './list-tournament-teams.js';
import { UpdateMatch } from './update-match.js';

const id = () => randomUUID() as UUID;
const organizer = id();

function tournament(visibility: 'publico' | 'privado', deadline: Date | null = null): Tournament {
  return new Tournament(
    id(), organizer, id(), null, 'Copa', 3, 'liga', visibility,
    null, null, deadline, 'puntos_aciertos_fecha', 1, null,
  );
}

const match = (over: Partial<FixtureMatch> = {}): FixtureMatch => ({
  id: id(),
  round: 1,
  date: new Date('2026-12-01T20:00:00Z'),
  status: 'pendiente',
  home: { id: id(), name: 'A' },
  away: { id: id(), name: 'B' },
  homeScore: null,
  awayScore: null,
  ...over,
});

describe('fixture: casos de uso', () => {
  const tournaments = { findById: vi.fn() };
  const supervisors = { isSupervisorOf: vi.fn() };
  const participants = { exists: vi.fn() };
  const fixture = {
    addTeam: vi.fn(),
    listTeams: vi.fn(),
    createMatch: vi.fn(),
    updateMatch: vi.fn(),
    roundFixture: vi.fn(),
  };
  const org = { userId: organizer, roles: ['ADMIN'] };
  const jugador = { userId: id(), roles: ['JUGADOR'] };

  beforeEach(() => {
    vi.resetAllMocks();
    supervisors.isSupervisorOf.mockResolvedValue(false);
    participants.exists.mockResolvedValue(false);
  });

  describe('AddTournamentTeam', () => {
    const useCase = new AddTournamentTeam(tournaments as never, supervisors as never, fixture as never);

    it('404 sin torneo y 403 si no gestiona', async () => {
      tournaments.findById.mockResolvedValue(null);
      await expect(useCase.execute(org, id(), 'A')).rejects.toBeInstanceOf(TournamentNotFoundError);
      tournaments.findById.mockResolvedValue(tournament('publico'));
      await expect(useCase.execute(jugador, id(), 'A')).rejects.toBeInstanceOf(
        NotAllowedToManageTournamentError,
      );
      expect(fixture.addTeam).not.toHaveBeenCalled();
    });

    it('recorta el nombre y rechaza vacío', async () => {
      const t = tournament('publico');
      tournaments.findById.mockResolvedValue(t);
      fixture.addTeam.mockResolvedValue({ id: id(), name: 'Pumas' });
      await useCase.execute(org, t.id, '  Pumas ');
      expect(fixture.addTeam).toHaveBeenCalledWith(t.id, 'Pumas');
      await expect(useCase.execute(org, t.id, '   ')).rejects.toBeInstanceOf(ValidationFailedError);
    });

    it('un supervisor de ese torneo puede', async () => {
      const t = tournament('privado');
      tournaments.findById.mockResolvedValue(t);
      supervisors.isSupervisorOf.mockResolvedValue(true);
      fixture.addTeam.mockResolvedValue({ id: id(), name: 'A' });
      await useCase.execute({ userId: id(), roles: ['SUPERVISOR'] }, t.id, 'A');
      expect(fixture.addTeam).toHaveBeenCalled();
    });
  });

  describe('CreateMatch y UpdateMatch', () => {
    const create = new CreateMatch(tournaments as never, supervisors as never, fixture as never);
    const update = new UpdateMatch(tournaments as never, supervisors as never, fixture as never);

    it('local y visitante iguales: 400 sin tocar el repositorio', async () => {
      const t = tournament('publico');
      tournaments.findById.mockResolvedValue(t);
      const team = id();
      await expect(
        create.execute(org, t.id, { round: 1, homeTeamId: team, awayTeamId: team, date: null }),
      ).rejects.toBeInstanceOf(ValidationFailedError);
      await expect(
        update.execute(org, t.id, id(), { homeTeamId: team, awayTeamId: team }),
      ).rejects.toBeInstanceOf(ValidationFailedError);
      expect(fixture.createMatch).not.toHaveBeenCalled();
      expect(fixture.updateMatch).not.toHaveBeenCalled();
    });

    it('editar sin campos: 400', async () => {
      tournaments.findById.mockResolvedValue(tournament('publico'));
      await expect(update.execute(org, id(), id(), {})).rejects.toBeInstanceOf(ValidationFailedError);
    });

    it('devuelve el cierre de pronósticos con la fecha límite del torneo', async () => {
      const deadline = new Date('2026-11-30T00:00:00Z');
      const t = tournament('publico', deadline);
      tournaments.findById.mockResolvedValue(t);
      fixture.createMatch.mockResolvedValue(match());
      const created = await create.execute(org, t.id, {
        round: 1,
        homeTeamId: id(),
        awayTeamId: id(),
        date: new Date('2026-12-01T20:00:00Z'),
      });
      expect(created.predictionsCloseAt).toEqual(deadline);
      expect(fixture.createMatch).toHaveBeenCalledWith(expect.objectContaining({ tournamentId: t.id, round: 1 }));
    });

    it('un jugador no puede crear partidos', async () => {
      tournaments.findById.mockResolvedValue(tournament('publico'));
      await expect(
        create.execute(jugador, id(), { round: 1, homeTeamId: id(), awayTeamId: id(), date: null }),
      ).rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
    });
  });

  describe('ListMatches y ListTournamentTeams', () => {
    const list = new ListMatches(
      tournaments as never,
      supervisors as never,
      participants as never,
      fixture as never,
    );
    const teams = new ListTournamentTeams(
      tournaments as never,
      supervisors as never,
      participants as never,
      fixture as never,
    );

    it('privado: anónimo y no miembro reciben 403; participante lo ve', async () => {
      const t = tournament('privado');
      tournaments.findById.mockResolvedValue(t);
      await expect(list.execute(null, t.id, 1)).rejects.toBeInstanceOf(NotAllowedToViewTournamentError);
      await expect(teams.execute(jugador, t.id)).rejects.toBeInstanceOf(NotAllowedToViewTournamentError);
      participants.exists.mockResolvedValue(true);
      fixture.listTeams.mockResolvedValue([]);
      await expect(teams.execute(jugador, t.id)).resolves.toEqual([]);
    });

    it('jornada inexistente: 404', async () => {
      tournaments.findById.mockResolvedValue(tournament('publico'));
      fixture.roundFixture.mockResolvedValue(null);
      await expect(list.execute(null, id(), 9)).rejects.toBeInstanceOf(RoundNotFoundError);
    });

    it('calcula abierto/cerrado con la hora de la base', async () => {
      const t = tournament('publico');
      tournaments.findById.mockResolvedValue(t);
      const open = match({ date: new Date('2026-12-01T20:00:00Z') });
      const closed = match({ date: new Date('2026-11-01T20:00:00Z') });
      const played = match({ status: 'jugado', date: null, homeScore: 1, awayScore: 0 });
      fixture.roundFixture.mockResolvedValue({
        round: 1,
        rounds: [{ number: 1, matches: 3, pending: 2 }],
        matches: [open, closed, played],
        now: new Date('2026-11-25T00:00:00Z'),
      });
      const view = await list.execute(null, t.id, null);
      expect(fixture.roundFixture).toHaveBeenCalledWith(t.id, null);
      expect(view.matches.map((m) => m.predictionsOpen)).toEqual([true, false, false]);
      expect(view.matches[0].predictionsCloseAt).toEqual(open.date);
    });
  });
});
