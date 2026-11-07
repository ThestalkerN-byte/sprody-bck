import { describe, expect, it, vi } from 'vitest';
import {
  CannotRemoveOwnSuperadminError,
  NotAllowedToUpdateProfileError,
  NotAllowedToUpdateRolesError,
  UserNotFoundError,
} from '../application/users/errors.js';
import { UserErrorFilter } from './user-error.filter.js';

function run(error: Parameters<UserErrorFilter['catch']>[0]) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = { switchToHttp: () => ({ getResponse: () => ({ status }) }) };
  new UserErrorFilter().catch(error, host as never);
  return { status: status.mock.calls[0][0], body: json.mock.calls[0][0] };
}

describe('UserErrorFilter', () => {
  it.each([
    [new UserNotFoundError(), 404],
    [new NotAllowedToUpdateRolesError(), 403],
    [new NotAllowedToUpdateProfileError(), 403],
    [new CannotRemoveOwnSuperadminError(), 409],
  ])('%s se traduce a %i', (error, expected) => {
    const { status, body } = run(error);
    expect(status).toBe(expected);
    expect(body).toMatchObject({ statusCode: expected, message: error.message });
  });
});
