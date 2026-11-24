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
  ])('%s se traduce a %i', (error, expected) => {
    const { status, body } = run(error);
    expect(status).toBe(expected);
    expect(body).toMatchObject({
      statusCode: expected,
      message: error.message,
    });
  });
});
