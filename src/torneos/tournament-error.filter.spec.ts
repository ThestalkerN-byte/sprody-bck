import { describe, expect, it, vi } from 'vitest';
import {
  AlreadyParticipantError,
  AlreadySupervisorError,
  OrganizerCannotBeSupervisorError,
  SupervisorNotFoundError,
  SupervisorUserNotFoundError,
  JoinRequestAlreadyPendingError,
  JoinRequestAlreadyResolvedError,
  InvitationLinkNotFoundError,
  JoinRequestNotFoundError,
  NotAllowedToCreateTournamentError,
  NotTournamentOrganizerError,
  TournamentLockedError,
  TournamentNotPrivateError,
  NotAllowedToManageTournamentError,
  TournamentNotFoundError,
  DuplicateTeamError,
  MatchHasPredictionsError,
  MatchNotEditableError,
  MatchNotFoundError,
  NotAllowedToPredictForOthersError,
  NotAllowedToViewTournamentError,
  NotTournamentParticipantError,
  PredictionClosedError,
  PredictionRejectedError,
  ResultNotAllowedError,
  RoundNotFoundError,
  TeamAlreadyPlaysInRoundError,
  TeamHasMatchesError,
  TeamNotFoundError,
  ParticipantNotFoundError,
  CannotRemoveOrganizerError,
  CannotLeaveStartedTournamentError,
  TournamentFinishedError,
  TournamentAlreadyFinishedError,
  TournamentHasPendingMatchesError,
} from '../application/tournaments/errors.js';
import { TournamentErrorFilter } from './tournament-error.filter.js';

function run(error: Parameters<TournamentErrorFilter['catch']>[0]) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = { switchToHttp: () => ({ getResponse: () => ({ status }) }) };
  new TournamentErrorFilter().catch(error, host as never);
  return { status: status.mock.calls[0][0], body: json.mock.calls[0][0] };
}

describe('TournamentErrorFilter', () => {
  it.each([
    [new TournamentNotFoundError(), 404],
    [new JoinRequestNotFoundError(), 404],
    [new InvitationLinkNotFoundError(), 404],
    [new NotTournamentOrganizerError(), 403],
    [new TournamentNotPrivateError(), 409],
    [new NotAllowedToManageTournamentError(), 403],
    [new AlreadyParticipantError(), 409],
    [new JoinRequestAlreadyPendingError(), 409],
    [new JoinRequestAlreadyResolvedError(), 409],
    [new TournamentLockedError('bloqueado'), 409],
    [new NotAllowedToCreateTournamentError(), 403],
    [new SupervisorUserNotFoundError(), 404],
    [new SupervisorNotFoundError(), 404],
    [new AlreadySupervisorError('otro'), 409],
    [new OrganizerCannotBeSupervisorError(), 409],
    [new TeamNotFoundError(), 404],
    [new RoundNotFoundError(), 404],
    [new MatchNotFoundError(), 404],
    [new ParticipantNotFoundError(), 404],
    [new CannotRemoveOrganizerError(), 409],
    [new CannotLeaveStartedTournamentError(), 409],
    [new TournamentFinishedError(), 409],
    [new TournamentAlreadyFinishedError(), 409],
    [new TournamentHasPendingMatchesError(), 409],
    [new NotAllowedToViewTournamentError(), 403],
    [new NotTournamentParticipantError(), 403],
    [new NotAllowedToPredictForOthersError(), 403],
    [new PredictionRejectedError(), 403],
    [new DuplicateTeamError(), 409],
    [new TeamAlreadyPlaysInRoundError(), 409],
    [new MatchNotEditableError('no'), 409],
    [new PredictionClosedError(), 409],
    [new ResultNotAllowedError(), 409],
    [new MatchHasPredictionsError(3), 409],
    [new TeamHasMatchesError(2), 409],
  ])('%s se traduce a %i', (error, expected) => {
    const { status, body } = run(error);
    expect(status).toBe(expected);
    expect(body).toMatchObject({
      statusCode: expected,
      message: error.message,
    });
  });

  it('operaciones masivas: incluye `detalles` por partido; sin detalle no agrega la clave', () => {
    const issues = [{ partidoId: 'p1', motivo: 'cerrado' as const }];
    expect(run(new PredictionClosedError(issues)).body).toMatchObject({ statusCode: 409, detalles: issues });
    expect(run(new MatchNotFoundError()).body).not.toHaveProperty('detalles');
  });

  it('409 equipo_con_partidos trae la cantidad de partidos', () => {
    expect(run(new TeamHasMatchesError(2)).body).toEqual({
      statusCode: 409,
      message: 'El equipo juega 2 partidos en este torneo: eliminalos o cambiá los equipos antes de quitarlo',
      error: 'Conflict',
      motivo: 'equipo_con_partidos',
      partidos: 2,
    });
    expect(run(new TeamHasMatchesError(1)).body.message).toMatch(/^El equipo juega 1 partido en/);
  });

  it('409 con motivo: con_pronosticos (y la cantidad), partido_jugado y torneo_finalizado', () => {
    expect(run(new MatchHasPredictionsError(3)).body).toEqual({
      statusCode: 409,
      message: 'El partido tiene 3 pronósticos: para eliminarlo igual enviá borrarPronosticos=true',
      error: 'Conflict',
      motivo: 'con_pronosticos',
      pronosticos: 3,
    });
    expect(run(new MatchHasPredictionsError(1)).body.message).toMatch(/^El partido tiene 1 pronóstico:/);
    expect(run(new MatchNotEditableError('No se puede eliminar un partido ya jugado', 'partido_jugado')).body).toEqual({
      statusCode: 409,
      message: 'No se puede eliminar un partido ya jugado',
      error: 'Conflict',
      motivo: 'partido_jugado',
    });
    expect(run(new TournamentFinishedError()).body).toEqual({
      statusCode: 409,
      message: 'El torneo está finalizado y no admite cambios',
      error: 'Conflict',
      motivo: 'torneo_finalizado',
    });
  });

  it('los errores sin motivo no agregan la clave', () => {
    expect(run(new MatchNotEditableError('no')).body).not.toHaveProperty('motivo');
    expect(run(new DuplicateTeamError()).body).not.toHaveProperty('motivo');
    expect(run(new MatchNotFoundError()).body).not.toHaveProperty('pronosticos');
  });
});
