import { randomUUID, type UUID } from 'crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Tournament } from '../../domain/tournament/tournament.js';
import { type PredictionMatchSnapshot } from '../../domain/prediction/prediction.repository.js';
import { ValidationFailedError } from '../auth/errors.js';
import {
  MatchNotFoundError,
  NotAllowedToManageTournamentError,
  NotAllowedToPredictForOthersError,
  NotTournamentParticipantError,
  PredictionClosedError,
  ResultNotAllowedError,
  TournamentNotFoundError,
  UNDATED_RESULT_MESSAGE,
} from './errors.js';
import { ListMyPredictions } from './list-my-predictions.js';
import { predictionWindowGuard } from './prediction-guards.js';
import { assertResultAllowed, RecordMatchResult } from './record-match-result.js';
import { UpsertPrediction } from './upsert-prediction.js';
import { UpsertPredictionsBulk } from './upsert-predictions-bulk.js';

const id = () => randomUUID() as UUID;
const organizer = id();
const NOW = new Date('2026-11-25T12:00:00Z');

function tournament(deadline: Date | null = null): Tournament {
  return new Tournament(
    id(), organizer, id(), null, 'Copa', 3, 'liga', 'privado',
    null, null, deadline, 'puntos_aciertos_fecha', 1, null,
  );
}

const snapshot = (matchId: UUID, over: Partial<PredictionMatchSnapshot> = {}): PredictionMatchSnapshot => ({
  matchId,
  status: 'pendiente',
  date: new Date('2026-12-01T20:00:00Z'),
  tournamentDeadline: null,
  now: NOW,
  ...over,
});

describe('predictionWindowGuard (todo o nada, con hora de la base)', () => {
  const a = id();
  const b = id();

  it('partido ajeno o inexistente: 404 con detalle', () => {
    const guard = predictionWindowGuard([a, b], true);
    expect(() => guard(new Map([[a, snapshot(a)]]))).toThrow(MatchNotFoundError);
    try {
      guard(new Map([[a, snapshot(a)]]));
    } catch (error) {
      expect((error as MatchNotFoundError).details).toEqual([{ partidoId: b, motivo: 'no_existe' }]);
    }
  });

  it('jugado, pasado el inicio o pasada la fecha límite del torneo: 409 con detalle', () => {
    const guard = predictionWindowGuard([a, b], true);
    const closed = new Map([
      [a, snapshot(a, { status: 'jugado' })],
      [b, snapshot(b, { tournamentDeadline: new Date('2026-11-25T11:59:59Z') })],
    ]);
    try {
      guard(closed);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(PredictionClosedError);
      expect((error as PredictionClosedError).details).toEqual([
        { partidoId: a, motivo: 'cerrado' },
        { partidoId: b, motivo: 'cerrado' },
      ]);
    }
    const started = new Map([[a, snapshot(a, { date: NOW })], [b, snapshot(b)]]);
    expect(() => guard(started)).toThrow(PredictionClosedError);
  });

  it('abiertos: no lanza; sin detalle en el individual', () => {
    expect(() => predictionWindowGuard([a], false)(new Map([[a, snapshot(a, { date: null })]]))).not.toThrow();
    try {
      predictionWindowGuard([a], false)(new Map());
    } catch (error) {
      expect((error as MatchNotFoundError).details).toBeUndefined();
    }
  });
});

describe('casos de uso de pronósticos y resultados', () => {
  const tournaments = { findById: vi.fn() };
  const supervisors = { isSupervisorOf: vi.fn() };
  const participants = { exists: vi.fn() };
  const predictions = { save: vi.fn(), listMine: vi.fn() };
  const results = { record: vi.fn() };
  const player = { userId: id(), roles: ['JUGADOR'] };
  const supervisor = { userId: id(), roles: ['SUPERVISOR'] };
  let t: Tournament;

  beforeEach(() => {
    vi.resetAllMocks();
    t = tournament();
    tournaments.findById.mockResolvedValue(t);
    supervisors.isSupervisorOf.mockResolvedValue(false);
    participants.exists.mockResolvedValue(true);
    predictions.save.mockImplementation(async (cmd) => cmd.predictions.map(() => ({ id: id() })));
  });

  describe('UpsertPrediction', () => {
    const useCase = new UpsertPrediction(
      tournaments as never,
      supervisors as never,
      participants as never,
      predictions as never,
    );

    it('el jugador carga el suyo (cargado por él mismo)', async () => {
      const match = id();
      await useCase.execute(player, t.id, match, { home: 2, away: 1 });
      expect(participants.exists).toHaveBeenCalledWith(t.id, player.userId);
      expect(predictions.save.mock.calls[0][0]).toEqual({
        tournamentId: t.id,
        userId: player.userId,
        loadedBy: player.userId,
        predictions: [{ matchId: match, home: 2, away: 1 }],
      });
    });

    it('a nombre de otro: solo un supervisor de ESE torneo; el destino debe participar', async () => {
      const target = id();
      await expect(
        useCase.execute(player, t.id, id(), { home: 0, away: 0, userId: target }),
      ).rejects.toBeInstanceOf(NotAllowedToPredictForOthersError);
      expect(supervisors.isSupervisorOf).toHaveBeenCalledWith(t.id, player.userId);

      supervisors.isSupervisorOf.mockResolvedValue(true);
      participants.exists.mockResolvedValue(false);
      await expect(
        useCase.execute(supervisor, t.id, id(), { home: 0, away: 0, userId: target }),
      ).rejects.toBeInstanceOf(NotTournamentParticipantError);

      participants.exists.mockResolvedValue(true);
      await useCase.execute(supervisor, t.id, id(), { home: 0, away: 0, userId: target });
      expect(predictions.save.mock.calls[0][0]).toMatchObject({ userId: target, loadedBy: supervisor.userId });
    });

    it('no participante: 403 sin escribir; torneo inexistente: 404', async () => {
      participants.exists.mockResolvedValue(false);
      await expect(useCase.execute(player, t.id, id(), { home: 1, away: 0 })).rejects.toBeInstanceOf(
        NotTournamentParticipantError,
      );
      tournaments.findById.mockResolvedValue(null);
      await expect(useCase.execute(player, id(), id(), { home: 1, away: 0 })).rejects.toBeInstanceOf(
        TournamentNotFoundError,
      );
      expect(predictions.save).not.toHaveBeenCalled();
    });

    it('pasa al repositorio una guardia que cierra por plazo (D3: también para el supervisor)', async () => {
      const match = id();
      await useCase.execute(player, t.id, match, { home: 1, away: 0 });
      const guard = predictions.save.mock.calls[0][1];
      expect(() => guard(new Map([[match, snapshot(match, { status: 'jugado' })]]))).toThrow(
        PredictionClosedError,
      );
      expect(() => guard(new Map())).toThrow(MatchNotFoundError);
    });
  });

  describe('UpsertPredictionsBulk', () => {
    const useCase = new UpsertPredictionsBulk(tournaments as never, participants as never, predictions as never);

    it('repetidos, vacío o más de 50: 400 sin tocar la base', async () => {
      const m = id();
      await expect(
        useCase.execute(player, t.id, [
          { matchId: m, home: 1, away: 0 },
          { matchId: m, home: 2, away: 0 },
        ]),
      ).rejects.toBeInstanceOf(ValidationFailedError);
      await expect(useCase.execute(player, t.id, [])).rejects.toBeInstanceOf(ValidationFailedError);
      const many = Array.from({ length: 51 }, () => ({ matchId: id(), home: 0, away: 0 }));
      await expect(useCase.execute(player, t.id, many)).rejects.toBeInstanceOf(ValidationFailedError);
      expect(predictions.save).not.toHaveBeenCalled();
    });

    it('siempre a nombre propio y con guardia detallada', async () => {
      const [a, b] = [id(), id()];
      await useCase.execute(player, t.id, [
        { matchId: a, home: 1, away: 0 },
        { matchId: b, home: 0, away: 0 },
      ]);
      const [cmd, guard] = predictions.save.mock.calls[0];
      expect(cmd).toMatchObject({ userId: player.userId, loadedBy: player.userId });
      try {
        guard(new Map([[a, snapshot(a)]]));
      } catch (error) {
        expect((error as MatchNotFoundError).details).toEqual([{ partidoId: b, motivo: 'no_existe' }]);
      }
    });

    it('no participante: 403', async () => {
      participants.exists.mockResolvedValue(false);
      await expect(
        useCase.execute(player, t.id, [{ matchId: id(), home: 1, away: 0 }]),
      ).rejects.toBeInstanceOf(NotTournamentParticipantError);
    });
  });

  describe('ListMyPredictions', () => {
    const useCase = new ListMyPredictions(tournaments as never, participants as never, predictions as never);

    it('filtra por el usuario del token y calcula cerrado con la hora de la base', async () => {
      const m = {
        id: id(), round: 1, date: new Date('2026-12-01T20:00:00Z'), status: 'pendiente' as const,
        home: { id: id(), name: 'A' }, away: { id: id(), name: 'B' }, homeScore: null, awayScore: null,
      };
      predictions.listMine.mockResolvedValue({
        rows: [{ match: m, prediction: null }],
        tournamentDeadline: new Date('2026-11-20T00:00:00Z'),
        now: NOW,
      });
      const items = await useCase.execute(player, t.id, 1);
      expect(predictions.listMine).toHaveBeenCalledWith(t.id, player.userId, 1);
      expect(items[0]).toMatchObject({ closed: true, prediction: null });
      expect(items[0].match.predictionsCloseAt).toEqual(new Date('2026-11-20T00:00:00Z'));
    });

    it('no participante: 403', async () => {
      participants.exists.mockResolvedValue(false);
      await expect(useCase.execute(player, t.id, null)).rejects.toBeInstanceOf(NotTournamentParticipantError);
      expect(predictions.listMine).not.toHaveBeenCalled();
    });
  });

  describe('RecordMatchResult', () => {
    const useCase = new RecordMatchResult(tournaments as never, supervisors as never, results as never);

    it('solo quien gestiona ESE torneo (el rol global SUPERVISOR no alcanza)', async () => {
      await expect(useCase.execute(supervisor, t.id, id(), { home: 1, away: 0 })).rejects.toBeInstanceOf(
        NotAllowedToManageTournamentError,
      );
      expect(results.record).not.toHaveBeenCalled();
    });

    it('el organizador carga con auditoría de quién lo hizo', async () => {
      const match = id();
      results.record.mockResolvedValue({
        match: { id: match, date: null }, evaluatedPredictions: 2, updatedStandings: 2, correction: false,
      });
      const res = await useCase.execute({ userId: organizer, roles: ['ADMIN'] }, t.id, match, { home: 1, away: 0 });
      expect(results.record.mock.calls[0][0]).toEqual({
        tournamentId: t.id,
        matchId: match,
        score: { home: 1, away: 0 },
        recordedBy: organizer,
      });
      expect(results.record.mock.calls[0][1]).toBe(assertResultAllowed);
      expect(res.match.predictionsCloseAt).toBeNull();
    });

    it('D5: antes del inicio 409; ya empezado se permite; inexistente 404', () => {
      const m = id();
      const base = { matchId: m, status: 'pendiente' as const, predictionDeadline: null };
      expect(() => assertResultAllowed(null)).toThrow(MatchNotFoundError);
      expect(() =>
        assertResultAllowed({ ...base, date: new Date('2026-11-25T12:00:01Z'), now: NOW }),
      ).toThrow(ResultNotAllowedError);
      expect(() => assertResultAllowed({ ...base, date: NOW, now: NOW })).not.toThrow();
    });

    it('partido sin fecha: 409 si el torneo no tiene fecha límite o todavía no venció', () => {
      const m = id();
      const base = { matchId: m, status: 'pendiente' as const, date: null, now: NOW };
      expect(() => assertResultAllowed({ ...base, predictionDeadline: null })).toThrow(UNDATED_RESULT_MESSAGE);
      expect(() =>
        assertResultAllowed({ ...base, predictionDeadline: new Date('2026-11-25T12:00:01Z') }),
      ).toThrow(ResultNotAllowedError);
      expect(() => assertResultAllowed({ ...base, predictionDeadline: NOW })).not.toThrow();
      expect(() =>
        assertResultAllowed({ ...base, status: 'jugado', predictionDeadline: new Date('2026-11-24T00:00:00Z') }),
      ).not.toThrow();
    });
  });
});
