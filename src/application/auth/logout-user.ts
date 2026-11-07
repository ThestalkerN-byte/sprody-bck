import { Clock } from '../../domain/auth/clock.js';
import { SessionRepository } from '../../domain/auth/session.repository.js';
import { TokenIssuer } from '../../domain/auth/token-issuer.js';

export class LogoutUser {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly tokens: TokenIssuer,
    private readonly clock: Clock,
  ) {}

  async execute(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }
    await this.sessions.revokeByHash(this.tokens.hashOpaque(refreshToken), this.clock.now());
  }
}
