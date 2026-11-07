import { Clock } from '../../domain/auth/clock.js';
import { PasswordHasher } from '../../domain/auth/password-hasher.js';
import { PasswordResetRepository } from '../../domain/auth/password-reset.repository.js';
import { SessionRepository } from '../../domain/auth/session.repository.js';
import { TokenIssuer } from '../../domain/auth/token-issuer.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import { InvalidResetLinkError } from './errors.js';
import { passwordChoiceErrors, throwIfErrors } from './validation.js';

export class ResetPassword {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly resets: PasswordResetRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenIssuer,
    private readonly clock: Clock,
  ) {}

  async execute(
    token: string,
    password: string,
    confirmation: string,
  ): Promise<{ message: string }> {
    throwIfErrors(passwordChoiceErrors(password, confirmation, 'contrasena'));

    const now = this.clock.now();
    const reset = await this.resets.findValidByHash(this.tokens.hashOpaque(token), now);
    if (!reset) {
      throw new InvalidResetLinkError();
    }

    const user = await this.users.findById(reset.userId);
    if (!user || !user.active) {
      throw new InvalidResetLinkError();
    }

    if (!(await this.resets.markUsed(reset.id, now))) {
      throw new InvalidResetLinkError();
    }

    await this.users.updatePassword(user.id, await this.hasher.hash(password), false, now);
    await this.sessions.revokeAllForUser(user.id, now);
    return { message: 'Contraseña actualizada' };
  }
}
