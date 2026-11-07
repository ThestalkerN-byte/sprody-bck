import { Clock } from '../../domain/auth/clock.js';
import { SessionRepository } from '../../domain/auth/session.repository.js';
import { TokenIssuer } from '../../domain/auth/token-issuer.js';
import { RoleRepository } from '../../domain/auth/role.repository.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import { type AuthResult } from './auth-result.js';
import { InvalidSessionError } from './errors.js';
import { SessionOpener } from './session-opener.js';

export class RefreshSession {
  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly sessions: SessionRepository,
    private readonly tokens: TokenIssuer,
    private readonly clock: Clock,
    private readonly opener: SessionOpener,
  ) {}

  async execute(refreshToken: string | undefined): Promise<AuthResult> {
    if (!refreshToken) {
      throw new InvalidSessionError();
    }

    const session = await this.sessions.consumeValid(
      this.tokens.hashOpaque(refreshToken),
      this.clock.now(),
    );
    if (!session) {
      throw new InvalidSessionError();
    }

    const user = await this.users.findById(session.userId);
    if (!user || !user.active) {
      throw new InvalidSessionError();
    }

    return this.opener.open(user, await this.roles.findNamesByUserId(user.id));
  }
}
