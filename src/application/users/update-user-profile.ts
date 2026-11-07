import { UUID } from 'crypto';
import { Clock } from '../../domain/auth/clock.js';
import { GeoRepository } from '../../domain/auth/geo.repository.js';
import { RoleRepository } from '../../domain/auth/role.repository.js';
import {
  UserRepository,
  type UserProfilePatch,
} from '../../domain/auth/user.repository.js';
import { ValidationFailedError, type FieldError } from '../auth/errors.js';
import { parsePastBirthDate, pushName, pushPlace, throwIfErrors } from '../auth/validation.js';
import { NotAllowedToUpdateProfileError, UserNotFoundError } from './errors.js';
import { type RolesActor, type UserWithRoles } from './update-user-roles.js';

export interface UpdateProfileCommand {
  nombre?: string | null;
  apellido?: string | null;
  fechaNacimiento?: string | null;
  paisId?: number | null;
  provinciaId?: number | null;
  ciudadId?: number | null;
}

export class UpdateUserProfile {
  constructor(
    private readonly users: UserRepository,
    private readonly roles: RoleRepository,
    private readonly geo: GeoRepository,
    private readonly clock: Clock,
  ) {}

  async execute(
    actor: RolesActor,
    targetId: UUID,
    command: UpdateProfileCommand,
  ): Promise<UserWithRoles> {
    if (actor.userId !== targetId && !actor.roles.includes('SADMIN')) {
      throw new NotAllowedToUpdateProfileError();
    }

    const current = await this.users.findById(targetId);
    if (!current) {
      throw new UserNotFoundError();
    }

    const errors: FieldError[] = [];
    const patch: UserProfilePatch = {};

    const hasPlace = [command.paisId, command.provinciaId, command.ciudadId].some(
      (id) => id !== undefined,
    );
    const hasAny =
      hasPlace ||
      [command.nombre, command.apellido, command.fechaNacimiento].some((v) => v !== undefined);
    if (!hasAny) {
      errors.push({ field: 'perfil', message: 'Indicá al menos un campo para modificar' });
    }

    if (command.nombre !== undefined) {
      const nombre = (command.nombre ?? '').trim();
      pushName(errors, nombre, 'nombre');
      patch.name = nombre;
    }
    if (command.apellido !== undefined) {
      const apellido = (command.apellido ?? '').trim();
      pushName(errors, apellido, 'apellido');
      patch.lastName = apellido;
    }
    if (command.fechaNacimiento !== undefined) {
      const fecha = (command.fechaNacimiento ?? '').trim();
      if (!fecha) {
        errors.push({ field: 'fechaNacimiento', message: 'Es obligatorio' });
      } else {
        const birthDate = parsePastBirthDate(errors, fecha, this.today());
        if (birthDate) {
          patch.birthDate = birthDate;
        }
      }
    }
    if (hasPlace) {
      pushPlace(errors, command.paisId ?? null, 'pais');
      pushPlace(errors, command.provinciaId ?? null, 'provincia');
      pushPlace(errors, command.ciudadId ?? null, 'ciudad');
    }

    throwIfErrors(errors);

    if (hasPlace) {
      const countryId = command.paisId as number;
      const provinceId = command.provinciaId as number;
      const cityId = command.ciudadId as number;
      if (!(await this.geo.locationExists(countryId, provinceId, cityId))) {
        throw new ValidationFailedError([
          { field: 'ciudad', message: 'La ubicación no es válida' },
        ]);
      }
      Object.assign(patch, { countryId, provinceId, cityId });
    }

    const user = await this.users.updateProfile(targetId, patch);
    if (!user) {
      throw new UserNotFoundError();
    }
    return { user, roles: await this.roles.findNamesByUserId(targetId) };
  }

  private today(): string {
    return this.clock.now().toISOString().slice(0, 10);
  }
}
