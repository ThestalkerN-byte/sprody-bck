import { randomUUID } from 'crypto';
import { AuthSettings } from '../../domain/auth/auth-settings.js';
import { Clock } from '../../domain/auth/clock.js';
import { PasswordResetNotifier } from '../../domain/auth/password-reset.notifier.js';
import { PasswordResetRepository } from '../../domain/auth/password-reset.repository.js';
import { TokenIssuer } from '../../domain/auth/token-issuer.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import { PasswordReset } from '../../domain/password-reset/passwordReset.js';

export const FORGOT_MESSAGE =
  'Si el correo está registrado, vas a recibir instrucciones para restablecer la contraseña.';

export class ForgotPassword {
  constructor(
    private readonly users: UserRepository,
    private readonly resets: PasswordResetRepository,
    private readonly tokens: TokenIssuer,
    private readonly notifier: PasswordResetNotifier,
    private readonly clock: Clock,
    private readonly settings: AuthSettings,
  ) {}

  async execute(email: string): Promise<{ message: string }> {
    const user = await this.users.findByEmail(email.trim().toLowerCase());

    if (!user || !user.active) {
      return { message: FORGOT_MESSAGE };
    }

    const now = this.clock.now();
    await this.resets.invalidateActive(user.id, now);
    const opaque = this.tokens.createOpaqueToken();
    const expiresAt = new Date(now.getTime() + this.settings.resetTtlMs);
    await this.resets.insert(
      new PasswordReset(randomUUID(), user.id, opaque.hash, expiresAt, null),
    );
    await this.notifier.notify(user.email, opaque.token, expiresAt);
    return { message: FORGOT_MESSAGE };
  }
}
