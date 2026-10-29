import { randomUUID, type UUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { User } from '../domain/abstract/users/user.js';
import { type AccessTokenPayload } from '../domain/auth/access-token.js';
import { Clock } from '../domain/auth/clock.js';
import { DuplicateEmailError } from '../domain/auth/duplicate-email.error.js';
import { GeoRepository } from '../domain/auth/geo.repository.js';
import { passwordPolicyError } from '../domain/auth/password-policy.js';
import { PasswordHasher } from '../domain/auth/password-hasher.js';
import { PasswordResetNotifier } from '../domain/auth/password-reset.notifier.js';
import { PasswordResetRepository } from '../domain/auth/password-reset.repository.js';
import { PLAYER_ROLE_ID } from '../domain/auth/player-role.js';
import { SessionRepository } from '../domain/auth/session.repository.js';
import { UserRepository } from '../domain/auth/user.repository.js';
import { PasswordReset } from '../domain/password-reset/passwordReset.js';
import { Session } from '../domain/session/session.js';
import { AUTH_CONFIG, type AuthConfig } from '../infrastructure/security/auth.config.js';
import { TokenService } from '../infrastructure/security/token.service.js';

export interface FieldError {
  field: string;
  message: string;
}

export interface PublicUser {
  id: string;
  nombre: string;
  apellido: string | null;
  email: string;
  fechaNacimiento: string | null;
  paisId: number | null;
  provinciaId: number | null;
  ciudadId: number | null;
  roles: string[];
  mustChangePassword: boolean;
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

export interface RegisterCommand {
  nombre: string;
  apellido: string;
  email: string;
  paisId: number | null;
  provinciaId: number | null;
  ciudadId: number | null;
  fechaNacimiento: string;
  contrasena: string;
  confirmarContrasena: string;
}

const FORGOT_MESSAGE =
  'Si el correo está registrado, vas a recibir instrucciones para restablecer la contraseña.';
const INVALID_RESET = 'El enlace para restablecer la contraseña no es válido';
const INVALID_CREDENTIALS = 'Credenciales inválidas';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly resets: PasswordResetRepository,
    private readonly geo: GeoRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly notifier: PasswordResetNotifier,
    private readonly clock: Clock,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  async register(command: RegisterCommand): Promise<AuthResult> {
    const nombre = command.nombre.trim();
    const apellido = command.apellido.trim();
    const email = command.email.trim().toLowerCase();
    const fechaNacimiento = command.fechaNacimiento.trim();
    const contrasena = command.contrasena;
    const confirmarContrasena = command.confirmarContrasena;
    const errors: FieldError[] = [];

    pushRequired(errors, nombre, 'nombre');
    pushRequired(errors, apellido, 'apellido');
    pushRequired(errors, email, 'email');
    pushPlace(errors, command.paisId, 'pais');
    pushPlace(errors, command.provinciaId, 'provincia');
    pushPlace(errors, command.ciudadId, 'ciudad');
    pushRequired(errors, fechaNacimiento, 'fechaNacimiento');
    pushRequired(errors, contrasena, 'contrasena');
    pushRequired(errors, confirmarContrasena, 'confirmarContrasena');
    pushMaxLength(errors, nombre, 'nombre', 120);
    pushMaxLength(errors, apellido, 'apellido', 120);
    pushMaxLength(errors, email, 'email', 255);

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push({ field: 'email', message: 'El correo no es válido' });
    }

    if (contrasena && confirmarContrasena && contrasena !== confirmarContrasena) {
      errors.push({
        field: 'confirmarContrasena',
        message: 'Las contraseñas no coinciden',
      });
    }

    if (contrasena) {
      const policy = passwordPolicyError(contrasena);
      if (policy) {
        errors.push({ field: 'contrasena', message: policy });
      }
    }

    const birthDate = fechaNacimiento ? parseBirthDate(fechaNacimiento) : null;
    if (fechaNacimiento && !birthDate) {
      errors.push({
        field: 'fechaNacimiento',
        message: 'La fecha de nacimiento no es válida',
      });
    } else if (birthDate && formatDate(birthDate)! >= this.today()) {
      errors.push({
        field: 'fechaNacimiento',
        message: 'La fecha de nacimiento no es válida',
      });
    }

    throwIfErrors(errors);

    const locationOk = await this.geo.locationExists(
      command.paisId as number,
      command.provinciaId as number,
      command.ciudadId as number,
    );
    if (!locationOk) {
      throw invalidData([
        { field: 'ciudad', message: 'La ubicación no es válida' },
      ]);
    }

    const passwordHash = await this.hasher.hash(contrasena);
    const user = new User(
      randomUUID(),
      nombre,
      email,
      passwordHash,
      true,
      false,
      null,
      apellido,
      birthDate,
      command.paisId,
      command.provinciaId,
      command.ciudadId,
    );

    try {
      const saved = await this.users.insert(user, PLAYER_ROLE_ID);
      const roles = await this.users.findRoleNames(saved.id);
      return this.openSession(saved, roles.length > 0 ? roles : ['jugador']);
    } catch (error) {
      if (error instanceof DuplicateEmailError) {
        throw new ConflictException('El correo ya está registrado');
      }
      throw error;
    }
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const user = await this.users.findByEmail(email.trim().toLowerCase());

    if (!user) {
      const dummy = await this.hasher.dummyHash();
      await this.hasher.verify(dummy, password);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    const passwordOk = await this.hasher.verify(user.passwordHash, password);
    if (!passwordOk) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }

    if (!user.active) {
      throw new ForbiddenException('La cuenta está inactiva');
    }

    const roles = await this.users.findRoleNames(user.id);
    return this.openSession(user, roles);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) {
      return;
    }

    await this.sessions.revokeByHash(
      this.tokens.hashOpaque(refreshToken),
      this.clock.now(),
    );
  }

  async refresh(refreshToken: string | undefined): Promise<AuthResult> {
    if (!refreshToken) {
      throw new UnauthorizedException('Sesión inválida');
    }

    const session = await this.sessions.consumeValid(
      this.tokens.hashOpaque(refreshToken),
      this.clock.now(),
    );
    if (!session) {
      throw new UnauthorizedException('Sesión inválida');
    }

    const user = await this.users.findById(session.userId);
    if (!user || !user.active) {
      throw new UnauthorizedException('Sesión inválida');
    }

    const roles = await this.users.findRoleNames(user.id);
    return this.openSession(user, roles);
  }

  async forgotPassword(email: string): Promise<{ message: string }> {
    const user = await this.users.findByEmail(email.trim().toLowerCase());

    if (!user || !user.active) {
      return { message: FORGOT_MESSAGE };
    }

    const now = this.clock.now();
    await this.resets.invalidateActive(user.id, now);
    const opaque = this.tokens.createOpaqueToken();
    const expiresAt = new Date(now.getTime() + this.config.resetTtlMs);
    await this.resets.insert(
      new PasswordReset(randomUUID(), user.id, opaque.hash, expiresAt, null),
    );
    await this.notifier.notify(user.email, opaque.token, expiresAt);
    return { message: FORGOT_MESSAGE };
  }

  async resetPassword(
    token: string,
    password: string,
    confirmation: string,
  ): Promise<{ message: string }> {
    const errors = passwordChoiceErrors(password, confirmation, 'contrasena');
    throwIfErrors(errors);

    const now = this.clock.now();
    const reset = await this.resets.findValidByHash(this.tokens.hashOpaque(token), now);
    if (!reset) {
      throw new BadRequestException(INVALID_RESET);
    }

    const user = await this.users.findById(reset.userId);
    if (!user || !user.active) {
      throw new BadRequestException(INVALID_RESET);
    }

    const marked = await this.resets.markUsed(reset.id, now);
    if (!marked) {
      throw new BadRequestException(INVALID_RESET);
    }

    await this.users.updatePassword(
      user.id,
      await this.hasher.hash(password),
      false,
      now,
    );
    await this.sessions.revokeAllForUser(user.id, now);
    return { message: 'Contraseña actualizada' };
  }

  async changePassword(
    userId: UUID,
    currentPassword: string,
    nextPassword: string,
  ): Promise<AuthResult> {
    const user = await this.users.findById(userId);
    if (!user || !user.active) {
      throw new UnauthorizedException('Debes iniciar sesión');
    }

    const currentOk = await this.hasher.verify(user.passwordHash, currentPassword);
    if (!currentOk) {
      throw invalidData([
        { field: 'contrasenaActual', message: 'La contraseña actual no es correcta' },
      ]);
    }

    if (!nextPassword) {
      throw invalidData([{ field: 'contrasenaNueva', message: 'Es obligatorio' }]);
    }

    if (currentPassword === nextPassword) {
      throw invalidData([
        {
          field: 'contrasenaNueva',
          message: 'La nueva contraseña tiene que ser distinta',
        },
      ]);
    }

    const policy = passwordPolicyError(nextPassword);
    if (policy) {
      throw invalidData([{ field: 'contrasenaNueva', message: policy }]);
    }

    const now = this.clock.now();
    await this.users.updatePassword(
      user.id,
      await this.hasher.hash(nextPassword),
      false,
      now,
    );
    await this.sessions.revokeAllForUser(user.id, now);

    const updated = await this.users.findById(user.id);
    if (!updated) {
      throw new UnauthorizedException('Debes iniciar sesión');
    }

    const roles = await this.users.findRoleNames(updated.id);
    return this.openSession(updated, roles);
  }

  toPublicUser(user: User, roles: string[]): PublicUser {
    return toPublicUser(user, roles);
  }

  private async openSession(user: User, roles: string[]): Promise<AuthResult> {
    const now = this.clock.now();
    const opaque = this.tokens.createOpaqueToken();
    await this.sessions.insert(
      new Session(
        randomUUID(),
        user.id,
        opaque.hash,
        new Date(now.getTime() + this.config.refreshTtlMs),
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
      user: toPublicUser(user, roles),
    };
  }

  private today(): string {
    return this.clock.now().toISOString().slice(0, 10);
  }
}

export function toPublicUser(user: User, roles: string[]): PublicUser {
  return {
    id: user.id,
    nombre: user.name,
    apellido: user.lastName,
    email: user.email,
    fechaNacimiento: formatDate(user.birthDate),
    paisId: user.countryId,
    provinciaId: user.provinceId,
    ciudadId: user.cityId,
    roles,
    mustChangePassword: user.mustChangePassword,
  };
}

function pushRequired(errors: FieldError[], value: string, field: string): void {
  if (!value) {
    errors.push({ field, message: 'Es obligatorio' });
  }
}

function pushMaxLength(
  errors: FieldError[],
  value: string,
  field: string,
  max: number,
): void {
  if (value && value.length > max) {
    errors.push({ field, message: `Supera el máximo de ${max} caracteres` });
  }
}

function pushPlace(errors: FieldError[], value: number | null, field: string): void {
  if (value == null) {
    errors.push({ field, message: 'Es obligatorio' });
    return;
  }

  if (!Number.isInteger(value) || value <= 0) {
    errors.push({ field, message: 'No es válido' });
  }
}

function passwordChoiceErrors(
  password: string,
  confirmation: string,
  field: string,
): FieldError[] {
  const errors: FieldError[] = [];

  if (!password) {
    errors.push({ field, message: 'Es obligatorio' });
  } else {
    const policy = passwordPolicyError(password);
    if (policy) {
      errors.push({ field, message: policy });
    }
  }

  if (!confirmation) {
    errors.push({ field: 'confirmarContrasena', message: 'Es obligatorio' });
  } else if (password && password !== confirmation) {
    errors.push({
      field: 'confirmarContrasena',
      message: 'Las contraseñas no coinciden',
    });
  }

  return errors;
}

function parseBirthDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return null;
  }

  return date;
}

function formatDate(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

function invalidData(errors: FieldError[]): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    message: 'Datos inválidos',
    errors,
  });
}

function throwIfErrors(errors: FieldError[]): void {
  if (errors.length > 0) {
    throw invalidData(errors);
  }
}
