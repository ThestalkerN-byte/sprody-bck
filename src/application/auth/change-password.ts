import { type UUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { PasswordHasher } from '../../domain/auth/password-hasher.js';
import { passwordPolicyError } from '../../domain/auth/password-policy.js';
import { SessionRepository } from '../../domain/auth/session.repository.js';
import { RoleRepository } from '../../domain/auth/role.repository.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import { type AuthResult } from './auth-result.js';
import { NotAuthenticatedError, ValidationFailedError } from './errors.js';
import { SessionOpener } from './session-opener.js';

export class ChangePassword {
  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly clock: Clock,
    private readonly opener: SessionOpener,
  ) {}

  async execute(userId: UUID, currentPassword: string, nextPassword: string): Promise<AuthResult> {
    const user = await this.users.findById(userId);
    if (!user || !user.active) {
      throw new NotAuthenticatedError();
    }

    if (!(await this.hasher.verify(user.passwordHash, currentPassword))) {
      throw fail('contrasenaActual', 'La contraseña actual no es correcta');
    }
    if (!nextPassword) {
      throw fail('contrasenaNueva', 'Es obligatorio');
    }
    if (currentPassword === nextPassword) {
      throw fail('contrasenaNueva', 'La nueva contraseña tiene que ser distinta');
    }
    const policy = passwordPolicyError(nextPassword);
    if (policy) {
      throw fail('contrasenaNueva', policy);
    }

    const now = this.clock.now();
    await this.users.updatePassword(user.id, await this.hasher.hash(nextPassword), false, now);
    await this.sessions.revokeAllForUser(user.id, now);

    const updated = await this.users.findById(user.id);
    if (!updated) {
      throw new NotAuthenticatedError();
    }
    return this.opener.open(updated, await this.roles.findNamesByUserId(updated.id));
  }
}

function fail(field: string, message: string): ValidationFailedError {
  return new ValidationFailedError([{ field, message }]);
}
