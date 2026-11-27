import { randomUUID, type UUID } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Tournament } from '../../domain/tournament/tournament.js';
import { type FixtureMatch } from '../../domain/match/fixture.js';
import { ValidationFailedError } from '../auth/errors.js';
import { AddTournamentTeam } from './add-tournament-team.js';
import { CreateMatch } from './create-match.js';
import { assertMatchDeletable, DeleteMatch } from './delete-match.js';
import {
  MatchHasPredictionsError,
  MatchNotEditableError,
  MatchNotFoundError,
  NotAllowedToManageTournamentError,
  NotAllowedToViewTournamentError,
  RoundNotFoundError,
  TeamHasMatchesError,
  TournamentFinishedError,
  TournamentNotFoundError,
} from './errors.js';
import { ListMatches } from './list-matches.js';
import { ListTournamentTeams } from './list-tournament-teams.js';
import { RemoveTournamentTeam } from './remove-tournament-team.js';
import { RecordMatchResult } from './record-match-result.js';
import { UpdateMatch } from './update-match.js';

const id = () => randomUUID() as UUID;
const organizer = id();

function tournament(
  visibility: 'publico' | 'privado',
  deadline: Date | null = null,
  status: 'activo' | 'finalizado' = 'activo',
): Tournament {
  return new Tournament(
    id(), organizer, id(), null, 'Copa', 3, 'liga', visibility,
    null, null, deadline, 'puntos_aciertos_fecha', 1, null, null, status,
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
    deleteMatch: vi.fn(),
    removeTeam: vi.fn(),
    roundFixture: vi.fn(),
  };
  const audit = { record: vi.fn() };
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

    it('torneo finalizado: quien no gestiona recibe 403 (no se entera del estado); el gestor, 409', async () => {
      const t = tournament('privado', null, 'finalizado');
      tournaments.findById.mockResolvedValue(t);
      const addTeam = new AddTournamentTeam(tournaments as never, supervisors as never, fixture as never);
      const results = { record: vi.fn() };
      const record = new RecordMatchResult(tournaments as never, supervisors as never, results as never);
      const intruso = { userId: id(), roles: ['ADMIN'] };
      const calls = [
        (a: typeof org) => addTeam.execute(a, t.id, 'A'),
        (a: typeof org) => create.execute(a, t.id, { round: 1, homeTeamId: id(), awayTeamId: id(), date: null }),
        (a: typeof org) => update.execute(a, t.id, id(), { date: null }),
        (a: typeof org) => record.execute(a, t.id, id(), { home: 1, away: 0 }),
      ];
      for (const call of calls) {
        await expect(call(intruso)).rejects.toBeInstanceOf(NotAllowedToManageTournamentError);
        await expect(call(org)).rejects.toBeInstanceOf(TournamentFinishedError);
      }
      expect(fixture.addTeam).not.toHaveBeenCalled();
      expect(fixture.createMatch).not.toHaveBeenCalled();
      expect(fixture.updateMatch).not.toHaveBeenCalled();
      expect(results.record).not.toHaveBeenCalled();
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

  describe('DeleteMatch', () => {
    const useCase = new DeleteMatch(
      tournaments as never,
      supervisors as never,
      fixture as never,
      audit as never,
    );
    const summary = (over: Partial<FixtureMatch> = {}) => ({
      match: match({ round: 3, ...over }),
      deletedPredictions: 2,
      updatedStandings: 1,
    });

    it('404 sin torneo; 403 si no gestiona, antes de mirar si está finalizado', async () => {
      tournaments.findById.mockResolvedValue(null);
      await expect(useCase.execute(org, id(), id(), false)).rejects.toBeInstanceOf(TournamentNotFoundError);
      tournaments.findById.mockResolvedValue(tournament('publico', null, 'finalizado'));
      await expect(useCase.execute(jugador, id(), id(), false)).rejects.toBeInstanceOf(
        NotAllowedToManageTournamentError,
      );
      expect(fixture.deleteMatch).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('409 si el torneo está finalizado (pre-chequeo, sin tocar el repositorio)', async () => {
      tournaments.findById.mockResolvedValue(tournament('publico', null, 'finalizado'));
      await expect(useCase.execute(org, id(), id(), true)).rejects.toBeInstanceOf(TournamentFinishedError);
      expect(fixture.deleteMatch).not.toHaveBeenCalled();
    });

    it('supervisor de ese torneo y SADMIN pueden; pasa el flag tal cual y la guardia', async () => {
      const t = tournament('privado');
      tournaments.findById.mockResolvedValue(t);
      fixture.deleteMatch.mockResolvedValue(summary());
      const m = id();
      supervisors.isSupervisorOf.mockResolvedValue(true);
      await useCase.execute({ userId: id(), roles: ['SUPERVISOR'] }, t.id, m, true);
      expect(fixture.deleteMatch).toHaveBeenLastCalledWith(
        { tournamentId: t.id, matchId: m, deletePredictions: true },
        expect.any(Function),
      );
      supervisors.isSupervisorOf.mockResolvedValue(false);
      await useCase.execute({ userId: id(), roles: ['SADMIN'] }, t.id, m, false);
      expect(fixture.deleteMatch).toHaveBeenLastCalledWith(
        { tournamentId: t.id, matchId: m, deletePredictions: false },
        expect.any(Function),
      );
      // La guardia que recibe el repo aplica el flag del pedido (acá false).
      const guard = fixture.deleteMatch.mock.calls[1][1];
      expect(() => guard({ matchId: m, status: 'pendiente', predictions: 1 })).toThrow(MatchHasPredictionsError);
    });

    it('audita la baja con los datos del partido y sin datos personales', async () => {
      const t = tournament('publico');
      tournaments.findById.mockResolvedValue(t);
      const s = summary();
      fixture.deleteMatch.mockResolvedValue(s);
      await useCase.execute(org, t.id, s.match.id, true);
      expect(audit.record).toHaveBeenCalledWith({
        tournamentId: t.id,
        matchId: s.match.id,
        round: 3,
        homeTeamId: s.match.home.id,
        awayTeamId: s.match.away.id,
        status: 'pendiente',
        date: s.match.date,
        deletedPredictions: 2,
        updatedStandings: 1,
        actorId: org.userId,
        at: expect.any(Date),
      });
      expect(JSON.stringify(audit.record.mock.calls[0][0])).not.toMatch(/@|email/i);
    });

    it('no audita si el repositorio rechaza; un fallo del log no rompe la baja', async () => {
      const t = tournament('publico');
      tournaments.findById.mockResolvedValue(t);
      fixture.deleteMatch.mockRejectedValue(new MatchHasPredictionsError(3));
      await expect(useCase.execute(org, t.id, id(), false)).rejects.toBeInstanceOf(MatchHasPredictionsError);
      expect(audit.record).not.toHaveBeenCalled();
      fixture.deleteMatch.mockResolvedValue(summary());
      audit.record.mockImplementation(() => {
        throw new Error('log caído');
      });
      await expect(useCase.execute(org, t.id, id(), false)).resolves.toBeUndefined();
    });
  });

  describe('RemoveTournamentTeam', () => {
    const useCase = new RemoveTournamentTeam(tournaments as never, supervisors as never, fixture as never);

    it('404 sin torneo; 403 si no gestiona, antes de mirar si está finalizado', async () => {
      tournaments.findById.mockResolvedValue(null);
      await expect(useCase.execute(org, id(), id())).rejects.toBeInstanceOf(TournamentNotFoundError);
      tournaments.findById.mockResolvedValue(tournament('publico', null, 'finalizado'));
      await expect(useCase.execute(jugador, id(), id())).rejects.toBeInstanceOf(
        NotAllowedToManageTournamentError,
      );
      expect(fixture.removeTeam).not.toHaveBeenCalled();
    });

    it('409 si el torneo está finalizado, sin tocar el repositorio', async () => {
      tournaments.findById.mockResolvedValue(tournament('publico', null, 'finalizado'));
      await expect(useCase.execute(org, id(), id())).rejects.toBeInstanceOf(TournamentFinishedError);
      expect(fixture.removeTeam).not.toHaveBeenCalled();
    });

    it('organizador, supervisor de ese torneo y SADMIN pueden; propaga el 409 del repo', async () => {
      const t = tournament('privado');
      const team = id();
      tournaments.findById.mockResolvedValue(t);
      await useCase.execute(org, t.id, team);
      expect(fixture.removeTeam).toHaveBeenLastCalledWith(t.id, team);
      supervisors.isSupervisorOf.mockResolvedValue(true);
      await useCase.execute({ userId: id(), roles: ['SUPERVISOR'] }, t.id, team);
      supervisors.isSupervisorOf.mockResolvedValue(false);
      await useCase.execute({ userId: id(), roles: ['SADMIN'] }, t.id, team);
      expect(fixture.removeTeam).toHaveBeenCalledTimes(3);
      fixture.removeTeam.mockRejectedValue(new TeamHasMatchesError(2));
      await expect(useCase.execute(org, t.id, team)).rejects.toBeInstanceOf(TeamHasMatchesError);
    });
  });

  describe('assertMatchDeletable', () => {
    const m = id();

    it('inexistente: 404; jugado: 409 partido_jugado aun con el flag', () => {
      expect(() => assertMatchDeletable(null, true)).toThrow(MatchNotFoundError);
      for (const flag of [false, true]) {
        try {
          assertMatchDeletable({ matchId: m, status: 'jugado', predictions: 0 }, flag);
          expect.unreachable();
        } catch (error) {
          expect(error).toBeInstanceOf(MatchNotEditableError);
          expect((error as MatchNotEditableError).reason).toBe('partido_jugado');
        }
      }
    });

    it('pendiente: sin pronósticos pasa; con pronósticos exige el flag', () => {
      expect(() => assertMatchDeletable({ matchId: m, status: 'pendiente', predictions: 0 }, false)).not.toThrow();
      try {
        assertMatchDeletable({ matchId: m, status: 'pendiente', predictions: 3 }, false);
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(MatchHasPredictionsError);
        expect((error as MatchHasPredictionsError).predictions).toBe(3);
        expect((error as MatchHasPredictionsError).message).toMatch(/3 pronósticos/);
      }
      expect(() => assertMatchDeletable({ matchId: m, status: 'pendiente', predictions: 3 }, true)).not.toThrow();
    });
  });
});
