import { Logger } from '@nestjs/common';
import { randomUUID, type UUID } from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LogMatchDeletionAudit } from './log-match-deletion.audit.js';

const id = () => randomUUID() as UUID;

describe('LogMatchDeletionAudit', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('una línea JSON con evento partido_eliminado y los campos en castellano', () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const entry = {
      tournamentId: id(),
      matchId: id(),
      round: 3,
      homeTeamId: id(),
      awayTeamId: id(),
      status: 'pendiente' as const,
      date: new Date('2026-12-01T18:00:00.000Z'),
      deletedPredictions: 3,
      updatedStandings: 2,
      actorId: id(),
      at: new Date('2026-11-27T12:00:00.000Z'),
    };
    new LogMatchDeletionAudit().record(entry);
    expect(log).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0][0] as string;
    expect(line).not.toContain('\n');
    expect(JSON.parse(line)).toEqual({
      evento: 'partido_eliminado',
      torneoId: entry.tournamentId,
      partidoId: entry.matchId,
      jornada: 3,
      localId: entry.homeTeamId,
      visitanteId: entry.awayTeamId,
      estado: 'pendiente',
      fecha: '2026-12-01T18:00:00.000Z',
      pronosticosEliminados: 3,
      posicionesActualizadas: 2,
      actorId: entry.actorId,
      en: '2026-11-27T12:00:00.000Z',
    });
  });

  it('partido sin fecha: fecha null', () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    new LogMatchDeletionAudit().record({
      tournamentId: id(), matchId: id(), round: 1, homeTeamId: id(), awayTeamId: id(),
      status: 'pendiente', date: null, deletedPredictions: 0, updatedStandings: 0,
      actorId: id(), at: new Date(),
    });
    expect(JSON.parse(log.mock.calls[0][0] as string).fecha).toBeNull();
  });
});
