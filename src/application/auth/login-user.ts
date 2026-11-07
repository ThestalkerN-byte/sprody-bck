import { PasswordHasher } from '../../domain/auth/password-hasher.js';
import { RoleRepository } from '../../domain/auth/role.repository.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import { type AuthResult } from './auth-result.js';
import { InactiveAccountError, InvalidCredentialsError } from './errors.js';
import { SessionOpener } from './session-opener.js';

export class LoginUser {
  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionOpener,
  ) {}

  async execute(email: string, password: string): Promise<AuthResult> {
    const user = await this.users.findByEmail(email.trim().toLowerCase());

    if (!user) {
      const dummy = await this.hasher.dummyHash();
      await this.hasher.verify(dummy, password);
      throw new InvalidCredentialsError();
    }

    if (!(await this.hasher.verify(user.passwordHash, password))) {
      throw new InvalidCredentialsError();
    }

    if (!user.active) {
      throw new InactiveAccountError();
    }

    return this.sessions.open(user, await this.roles.findNamesByUserId(user.id));
  }
}
