import { randomUUID } from 'crypto';
import { User } from '../../domain/abstract/users/user.js';
import { Clock } from '../../domain/auth/clock.js';
import { DuplicateEmailError } from '../../domain/auth/duplicate-email.error.js';
import { GeoRepository } from '../../domain/auth/geo.repository.js';
import { PasswordHasher } from '../../domain/auth/password-hasher.js';
import { passwordPolicyError } from '../../domain/auth/password-policy.js';
import { PLAYER_ROLE_NAME } from '../../domain/auth/player-role.js';
import { RoleRepository } from '../../domain/auth/role.repository.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import { type AuthResult } from './auth-result.js';
import { EmailAlreadyRegisteredError, ValidationFailedError, type FieldError } from './errors.js';
import { SessionOpener } from './session-opener.js';
import {
  formatDate,
  parseBirthDate,
  pushMaxLength,
  pushPlace,
  pushRequired,
  throwIfErrors,
} from './validation.js';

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

export class RegisterUser {
  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly geo: GeoRepository,
    private readonly hasher: PasswordHasher,
    private readonly clock: Clock,
    private readonly sessions: SessionOpener,
  ) {}

  async execute(command: RegisterCommand): Promise<AuthResult> {
    const nombre = command.nombre.trim();
    const apellido = command.apellido.trim();
    const email = command.email.trim().toLowerCase();
    const fechaNacimiento = command.fechaNacimiento.trim();
    const { contrasena, confirmarContrasena } = command;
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
      errors.push({ field: 'confirmarContrasena', message: 'Las contraseñas no coinciden' });
    }

    if (contrasena) {
      const policy = passwordPolicyError(contrasena);
      if (policy) {
        errors.push({ field: 'contrasena', message: policy });
      }
    }

    const birthDate = fechaNacimiento ? parseBirthDate(fechaNacimiento) : null;
    if (fechaNacimiento && !birthDate) {
      errors.push({ field: 'fechaNacimiento', message: 'La fecha de nacimiento no es válida' });
    } else if (birthDate && formatDate(birthDate)! >= this.today()) {
      errors.push({ field: 'fechaNacimiento', message: 'La fecha de nacimiento no es válida' });
    }

    throwIfErrors(errors);

    const locationOk = await this.geo.locationExists(
      command.paisId as number,
      command.provinciaId as number,
      command.ciudadId as number,
    );
    if (!locationOk) {
      throw new ValidationFailedError([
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
      const roleId = await this.roles.findIdByName(PLAYER_ROLE_NAME);
      if (!roleId) {
        throw new Error(`No existe el rol ${PLAYER_ROLE_NAME}`);
      }
      const saved = await this.users.insert(user, roleId);
      const roles = await this.roles.findNamesByUserId(saved.id);
      return await this.sessions.open(saved, roles.length > 0 ? roles : [PLAYER_ROLE_NAME]);
    } catch (error) {
      if (error instanceof DuplicateEmailError) {
        throw new EmailAlreadyRegisteredError();
      }
      throw error;
    }
  }

  private today(): string {
    return this.clock.now().toISOString().slice(0, 10);
  }
}
