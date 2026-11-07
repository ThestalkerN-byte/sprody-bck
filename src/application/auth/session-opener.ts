import { randomUUID } from 'crypto';
import { User } from '../../domain/abstract/users/user.js';
import { type AccessTokenPayload } from '../../domain/auth/access-token.js';
import { AuthSettings } from '../../domain/auth/auth-settings.js';
import { Clock } from '../../domain/auth/clock.js';
import { SessionRepository } from '../../domain/auth/session.repository.js';
import { TokenIssuer } from '../../domain/auth/token-issuer.js';
import { Session } from '../../domain/session/session.js';
import { type AuthResult } from './auth-result.js';

/** Crea la sesión (refresh opaco) y firma el access token. */
export class SessionOpener {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly tokens: TokenIssuer,
    private readonly clock: Clock,
    private readonly settings: AuthSettings,
  ) {}

  async open(user: User, roles: string[]): Promise<AuthResult> {
    const now = this.clock.now();
    const opaque = this.tokens.createOpaqueToken();
    await this.sessions.insert(
      new Session(
        randomUUID(),
        user.id,
        opaque.hash,
        new Date(now.getTime() + this.settings.refreshTtlMs),
        null,
      ),
    );

    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      roles,
      mustChangePassword: user.mustChangePassword,
      passwordUpdatedAt: user.passwordUpdatedAt?.toISOString() ?? null,
    };

    return {
      accessToken: this.tokens.signAccess(payload),
      refreshToken: opaque.token,
      user,
      roles,
    };
  }
}
