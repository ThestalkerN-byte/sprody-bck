import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID, type UUID } from 'crypto';
import { User } from '../domain/abstract/users/user.js';
import { Clock } from '../domain/auth/clock.js';
import { DuplicateEmailError } from '../domain/auth/duplicate-email.error.js';
import { GeoRepository, type GeoPlace } from '../domain/auth/geo.repository.js';
import { PasswordHasher } from '../domain/auth/password-hasher.js';
import { PasswordResetNotifier } from '../domain/auth/password-reset.notifier.js';
import { PasswordResetRepository } from '../domain/auth/password-reset.repository.js';
import { PLAYER_ROLE_ID } from '../domain/auth/player-role.js';
import { SessionRepository } from '../domain/auth/session.repository.js';
import { UserRepository } from '../domain/auth/user.repository.js';
import { PasswordReset } from '../domain/password-reset/passwordReset.js';
import { Session } from '../domain/session/session.js';
import type { AuthConfig } from '../infrastructure/security/auth.config.js';
import { TokenService } from '../infrastructure/security/token.service.js';
import { AuthService, type RegisterCommand } from './auth.service.js';

const countryId = 11;
const provinceId = 24;
const cityId = 100;
const now = new Date('2026-10-28T12:00:00.000Z');

describe('AuthService', () => {
  let users: MemoryUsers;
  let sessions: MemorySessions;
  let resets: MemoryResets;
  let geo: MemoryGeo;
  let notifier: MemoryNotifier;
  let clock: FixedClock;
  let service: AuthService;
  let tokens: TokenService;

  beforeEach(() => {
    users = new MemoryUsers();
    sessions = new MemorySessions();
    resets = new MemoryResets();
    geo = new MemoryGeo();
    notifier = new MemoryNotifier();
    clock = new FixedClock(now);
    const config = testConfig();
    tokens = new TokenService(config);
    service = new AuthService(
      users,
      sessions,
      resets,
      geo,
      new FakeHasher(),
      tokens,
      notifier,
      clock,
      config,
    );
  });

  it('registra un jugador con hash y sesión', async () => {
    const result = await service.register(validRegister());

    expect(result.user).toMatchObject({
      nombre: 'Ana',
      apellido: 'Lopez',
      email: 'ana@sprody.test',
      fechaNacimiento: '2000-01-15',
      paisId: countryId,
      mustChangePassword: false,
      roles: ['jugador'],
    });
    expect(result.accessToken).toBeTruthy();
    expect(users.lastRoleId).toBe(PLAYER_ROLE_ID);
    expect(users.users[0].passwordHash).toBe('hashed:Secreta1');
    expect(users.users[0].passwordHash).not.toBe('Secreta1');
    expect(sessions.rows[0].refreshTokenHash).toBe(tokens.hashOpaque(result.refreshToken));
  });

  it('rechaza el registro sin los datos obligatorios', async () => {
    const error = await rejection(service.register(emptyRegister()));

    expect(error).toBeInstanceOf(BadRequestException);
    const errors = fieldErrors(error);
    for (const field of ['nombre', 'apellido', 'pais', 'provincia', 'ciudad', 'fechaNacimiento']) {
      expect(errors).toContainEqual({ field, message: 'Es obligatorio' });
    }
  });

  it('rechaza una ubicación que no respeta la cascada', async () => {
    geo.locationOk = false;

    await expect(service.register(validRegister())).rejects.toBeInstanceOf(BadRequestException);
    expect(users.users).toHaveLength(0);
  });

  it('rechaza un correo ya registrado', async () => {
    await service.register(validRegister());

    await expect(service.register(validRegister())).rejects.toBeInstanceOf(ConflictException);
  });

  it('inicia sesión y usa el mismo mensaje si las credenciales fallan', async () => {
    await service.register(validRegister());
    const logged = await service.login('ana@sprody.test', 'Secreta1');
    expect(logged.user.email).toBe('ana@sprody.test');

    const unknown = await rejection(service.login('nadie@sprody.test', 'Secreta1'));
    const wrong = await rejection(service.login('ana@sprody.test', 'OtraClave1'));

    expect(unknown.getStatus()).toBe(401);
    expect(wrong.getStatus()).toBe(401);
    expect(text(unknown)).toBe(text(wrong));
  });

  it('rechaza una cuenta inactiva después de verificar la clave', async () => {
    await service.register(validRegister());
    users.users[0] = withActive(users.users[0], false);

    await expect(service.login('ana@sprody.test', 'Secreta1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.login('ana@sprody.test', 'OtraClave1')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('informa el primer inicio sin bloquear el login', async () => {
    const user = await saveUser(users, { mustChangePassword: true, password: 'Provisoria1' });
    const logged = await service.login(user.email, 'Provisoria1');

    expect(logged.user.mustChangePassword).toBe(true);
  });

  it('cierra la sesión revocando el refresh', async () => {
    const result = await service.register(validRegister());
    await service.logout(result.refreshToken);

    await expect(service.refresh(result.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rota el refresh', async () => {
    const result = await service.register(validRegister());
    const renewed = await service.refresh(result.refreshToken);

    expect(renewed.refreshToken).not.toBe(result.refreshToken);
    await expect(service.refresh(result.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(service.refresh(renewed.refreshToken)).resolves.toMatchObject({
      user: { email: 'ana@sprody.test' },
    });
  });

  it('pide la recuperación sin revelar si el correo existe', async () => {
    await service.register(validRegister());
    const known = await service.forgotPassword('ana@sprody.test');
    const unknown = await service.forgotPassword('nadie@sprody.test');

    expect(known).toEqual(unknown);
    expect(notifier.sent).toHaveLength(1);
    expect(resets.rows[0].tokenHash).toBe(tokens.hashOpaque(notifier.sent[0].token));
    expect(resets.rows[0].tokenHash).not.toBe(notifier.sent[0].token);
  });

  it('no envía recuperación de una cuenta inactiva', async () => {
    await service.register(validRegister());
    users.users[0] = withActive(users.users[0], false);

    await service.forgotPassword('ana@sprody.test');

    expect(notifier.sent).toHaveLength(0);
  });

  it('restablece la clave una sola vez y revoca las sesiones', async () => {
    const created = await service.register(validRegister());
    await service.forgotPassword('ana@sprody.test');
    const token = notifier.sent[0].token;

    await service.resetPassword(token, 'NuevaClave1', 'NuevaClave1');

    await expect(service.login('ana@sprody.test', 'Secreta1')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(service.login('ana@sprody.test', 'NuevaClave1')).resolves.toMatchObject({
      user: { mustChangePassword: false },
    });
    await expect(service.refresh(created.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      service.resetPassword(token, 'OtraClave12', 'OtraClave12'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rechaza un token de recuperación vencido', async () => {
    await service.register(validRegister());
    await service.forgotPassword('ana@sprody.test');
    clock.advance(31 * 60 * 1000);

    await expect(
      service.resetPassword(notifier.sent[0].token, 'NuevaClave1', 'NuevaClave1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.login('ana@sprody.test', 'Secreta1')).resolves.toBeTruthy();
  });

  it('cambia la contraseña logueado y deja atrás la provisoria', async () => {
    const user = await saveUser(users, { mustChangePassword: true, password: 'Provisoria1' });
    const changed = await service.changePassword(user.id, 'Provisoria1', 'NuevaClave1');

    expect(changed.user.mustChangePassword).toBe(false);
    await expect(service.login(user.email, 'Provisoria1')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(service.login(user.email, 'NuevaClave1')).resolves.toMatchObject({
      user: { mustChangePassword: false },
    });
  });

  it('rechaza la clave actual incorrecta y una clave nueva inválida', async () => {
    const created = await service.register(validRegister());
    const userId = users.users[0].id;

    await expect(service.changePassword(userId, 'OtraClave1', 'NuevaClave1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.changePassword(userId, 'Secreta1', 'Secreta1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.changePassword(userId, 'Secreta1', 'corta')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.refresh(created.refreshToken)).resolves.toBeTruthy();
  });
});

function validRegister(): RegisterCommand {
  return {
    nombre: ' Ana ',
    apellido: ' Lopez ',
    email: 'Ana@Sprody.test',
    paisId: countryId,
    provinciaId: provinceId,
    ciudadId: cityId,
    fechaNacimiento: '2000-01-15',
    contrasena: 'Secreta1',
    confirmarContrasena: 'Secreta1',
  };
}

function emptyRegister(): RegisterCommand {
  return {
    nombre: ' ',
    apellido: '',
    email: '',
    paisId: null,
    provinciaId: null,
    ciudadId: null,
    fechaNacimiento: '',
    contrasena: '',
    confirmarContrasena: '',
  };
}

function testConfig(): AuthConfig {
  return {
    accessSecret: 'test-access-secret-0123456789',
    accessTtl: '15m',
    refreshTtlMs: 7 * 24 * 60 * 60 * 1000,
    resetTtlMs: 30 * 60 * 1000,
    cookieSecure: false,
    cookieSameSite: 'lax',
    frontendOrigin: 'http://localhost:5173',
  };
}

async function rejection(promise: Promise<unknown>): Promise<BadRequestException> {
  try {
    await promise;
  } catch (error) {
    return error as BadRequestException;
  }

  throw new Error('Se esperaba un error');
}

function fieldErrors(error: BadRequestException): Array<{ field: string; message: string }> {
  return (error.getResponse() as { errors: Array<{ field: string; message: string }> }).errors;
}

function text(error: BadRequestException): string {
  return JSON.stringify(error.getResponse());
}

function withActive(user: User, active: boolean): User {
  return new User(
    user.id,
    user.name,
    user.email,
    user.passwordHash,
    active,
    user.mustChangePassword,
    user.passwordUpdatedAt,
    user.lastName,
    user.birthDate,
    user.countryId,
    user.provinceId,
    user.cityId,
  );
}

class FixedClock extends Clock {
  constructor(private current: Date) {
    super();
  }

  now(): Date {
    return this.current;
  }

  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

class FakeHasher extends PasswordHasher {
  hash(plain: string): Promise<string> {
    return Promise.resolve(`hashed:${plain}`);
  }

  verify(passwordHash: string, plain: string): Promise<boolean> {
    return Promise.resolve(passwordHash === `hashed:${plain}`);
  }

  dummyHash(): Promise<string> {
    return this.hash('sprody-timing-placeholder');
  }
}

class MemoryUsers extends UserRepository {
  users: User[] = [];
  roles = new Map<string, string[]>();
  lastRoleId: UUID | null = null;

  findByEmail(email: string): Promise<User | null> {
    return Promise.resolve(
      this.users.find((user) => user.email === email.toLowerCase()) ?? null,
    );
  }

  findById(id: UUID): Promise<User | null> {
    return Promise.resolve(this.users.find((user) => user.id === id) ?? null);
  }

  findRoleNames(userId: UUID): Promise<string[]> {
    return Promise.resolve(this.roles.get(userId) ?? []);
  }

  insert(user: User, roleId: UUID): Promise<User> {
    if (this.users.some((current) => current.email === user.email)) {
      return Promise.reject(new DuplicateEmailError());
    }

    this.users.push(user);
    this.lastRoleId = roleId;
    this.roles.set(user.id, [roleId === PLAYER_ROLE_ID ? 'jugador' : 'organizador']);
    return Promise.resolve(user);
  }

  updatePassword(
    id: UUID,
    passwordHash: string,
    mustChangePassword: boolean,
    passwordUpdatedAt: Date,
  ): Promise<void> {
    const current = this.users.find((user) => user.id === id);
    if (!current) {
      return Promise.reject(new Error('Usuario inexistente'));
    }

    this.users[this.users.indexOf(current)] = new User(
      current.id,
      current.name,
      current.email,
      passwordHash,
      current.active,
      mustChangePassword,
      passwordUpdatedAt,
      current.lastName,
      current.birthDate,
      current.countryId,
      current.provinceId,
      current.cityId,
    );
    return Promise.resolve();
  }
}

class MemorySessions extends SessionRepository {
  rows: Session[] = [];

  insert(session: Session): Promise<void> {
    this.rows.push(session);
    return Promise.resolve();
  }

  revokeByHash(refreshTokenHash: string, revokedAt: Date): Promise<void> {
    this.replace(
      (session) => session.refreshTokenHash === refreshTokenHash && !session.revokedAt,
      revokedAt,
    );
    return Promise.resolve();
  }

  consumeValid(refreshTokenHash: string, at: Date): Promise<Session | null> {
    const session = this.rows.find(
      (row) =>
        row.refreshTokenHash === refreshTokenHash &&
        !row.revokedAt &&
        row.expiresAt > at,
    );
    if (!session) {
      return Promise.resolve(null);
    }

    const revoked = new Session(
      session.id,
      session.userId,
      session.refreshTokenHash,
      session.expiresAt,
      at,
    );
    this.rows[this.rows.indexOf(session)] = revoked;
    return Promise.resolve(revoked);
  }

  revokeAllForUser(userId: UUID, revokedAt: Date): Promise<void> {
    this.rows = this.rows.map((session) =>
      session.userId === userId && !session.revokedAt
        ? new Session(
            session.id,
            session.userId,
            session.refreshTokenHash,
            session.expiresAt,
            revokedAt,
          )
        : session,
    );
    return Promise.resolve();
  }

  private replace(match: (session: Session) => boolean, revokedAt: Date): void {
    const session = this.rows.find(match);
    if (!session) {
      return;
    }

    this.rows[this.rows.indexOf(session)] = new Session(
      session.id,
      session.userId,
      session.refreshTokenHash,
      session.expiresAt,
      revokedAt,
    );
  }
}

class MemoryResets extends PasswordResetRepository {
  rows: PasswordReset[] = [];

  invalidateActive(userId: UUID, usedAt: Date): Promise<void> {
    this.rows = this.rows.map((reset) =>
      reset.userId === userId && !reset.usedAt
        ? new PasswordReset(reset.id, reset.userId, reset.tokenHash, reset.expiresAt, usedAt)
        : reset,
    );
    return Promise.resolve();
  }

  insert(reset: PasswordReset): Promise<void> {
    this.rows.push(reset);
    return Promise.resolve();
  }

  findValidByHash(tokenHash: string, at: Date): Promise<PasswordReset | null> {
    return Promise.resolve(
      this.rows.find(
        (reset) => reset.tokenHash === tokenHash && !reset.usedAt && reset.expiresAt > at,
      ) ?? null,
    );
  }

  markUsed(id: UUID, usedAt: Date): Promise<boolean> {
    const reset = this.rows.find(
      (row) => row.id === id && !row.usedAt && row.expiresAt > usedAt,
    );
    if (!reset) {
      return Promise.resolve(false);
    }

    this.rows[this.rows.indexOf(reset)] = new PasswordReset(
      reset.id,
      reset.userId,
      reset.tokenHash,
      reset.expiresAt,
      usedAt,
    );
    return Promise.resolve(true);
  }
}

class MemoryGeo extends GeoRepository {
  locationOk = true;

  listCountries(): Promise<GeoPlace[]> {
    return Promise.resolve([{ id: countryId, name: 'Argentina' }]);
  }

  listProvinces(id: number): Promise<GeoPlace[]> {
    return Promise.resolve(id === countryId ? [{ id: provinceId, name: 'Cordoba' }] : []);
  }

  listCities(country: number, province: number): Promise<GeoPlace[]> {
    return Promise.resolve(
      country === countryId && province === provinceId
        ? [{ id: cityId, name: 'Alta Gracia' }]
        : [],
    );
  }

  locationExists(): Promise<boolean> {
    return Promise.resolve(this.locationOk);
  }
}

class MemoryNotifier extends PasswordResetNotifier {
  sent: Array<{ email: string; token: string; expiresAt: Date }> = [];

  notify(email: string, token: string, expiresAt: Date): Promise<void> {
    this.sent.push({ email, token, expiresAt });
    return Promise.resolve();
  }
}

async function saveUser(
  users: MemoryUsers,
  options: { mustChangePassword: boolean; password: string },
): Promise<User> {
  const user = new User(
    randomUUID(),
    'Ana',
    'ana@sprody.test',
    `hashed:${options.password}`,
    true,
    options.mustChangePassword,
    null,
    'Lopez',
    new Date('2000-01-15T00:00:00.000Z'),
    countryId,
    provinceId,
    cityId,
  );
  users.users.push(user);
  users.roles.set(user.id, ['organizador']);
  return user;
}
