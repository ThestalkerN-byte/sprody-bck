import { UUID } from 'crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { User } from '../../domain/abstract/users/user.js';
import { Clock } from '../../domain/auth/clock.js';
import { GeoRepository } from '../../domain/auth/geo.repository.js';
import { RoleRepository } from '../../domain/auth/role.repository.js';
import { UserRepository, type UserProfilePatch } from '../../domain/auth/user.repository.js';
import { ValidationFailedError } from '../auth/errors.js';
import { NotAllowedToUpdateProfileError, UserNotFoundError } from './errors.js';
import { UpdateUserProfile } from './update-user-profile.js';

const ME = '11111111-1111-4111-8111-111111111111' as UUID;
const OTHER = '22222222-2222-4222-8222-222222222222' as UUID;
const MISSING = '33333333-3333-4333-8333-333333333333' as UUID;

class FakeUsers extends UserRepository {
  users = new Map<UUID, User>();
  constructor() {
    super();
    for (const id of [ME, OTHER]) {
      this.users.set(
        id,
        new User(id, 'Ana', `${id}@x.com`, 'h', true, false, null, 'Paz',
          new Date('1990-01-01T00:00:00.000Z'), 1, 2, 3),
      );
    }
  }
  findById = (id: UUID) => Promise.resolve(this.users.get(id) ?? null);
  findByEmail = () => Promise.resolve(null);
  insert = (u: User) => Promise.resolve(u);
  updatePassword = () => Promise.resolve();
  updateProfile(id: UUID, p: UserProfilePatch) {
    const c = this.users.get(id);
    if (!c) {
      return Promise.resolve(null);
    }
    const next = new User(c.id, p.name ?? c.name, c.email, c.passwordHash, c.active,
      c.mustChangePassword, c.passwordUpdatedAt, p.lastName ?? c.lastName,
      p.birthDate ?? c.birthDate, p.countryId ?? c.countryId,
      p.provinceId ?? c.provinceId, p.cityId ?? c.cityId);
    this.users.set(id, next);
    return Promise.resolve(next);
  }
}

class FakeRoles extends RoleRepository {
  findNamesByUserId = () => Promise.resolve(['JUGADOR']);
  findIdByName = () => Promise.resolve(null);
  findIdsByNames = () => Promise.resolve(new Map());
  replaceForUser = () => Promise.resolve();
}

class FakeGeo extends GeoRepository {
  listCountries = () => Promise.resolve([]);
  listProvinces = () => Promise.resolve([]);
  listCities = () => Promise.resolve([]);
  locationExists = (p: number, pr: number, c: number) =>
    Promise.resolve(p === 10 && pr === 20 && c === 30);
}

class FixedClock extends Clock {
  now = () => new Date('2026-06-15T12:00:00.000Z');
}

async function fieldsOf(promise: Promise<unknown>): Promise<string[]> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ValidationFailedError);
    return (error as ValidationFailedError).errors.map((e) => e.field);
  }
  throw new Error('no falló');
}

describe('UpdateUserProfile', () => {
  let users: FakeUsers;
  let useCase: UpdateUserProfile;
  const owner = { userId: ME, roles: ['JUGADOR'] };
  const sadmin = { userId: ME, roles: ['SADMIN'] };

  beforeEach(() => {
    users = new FakeUsers();
    useCase = new UpdateUserProfile(users, new FakeRoles(), new FakeGeo(), new FixedClock());
  });

  it('el dueño actualiza un campo y el resto queda intacto', async () => {
    const { user, roles } = await useCase.execute(owner, ME, { nombre: 'Lucía' });
    expect(user.name).toBe('Lucía');
    expect(user.lastName).toBe('Paz');
    expect(user.cityId).toBe(3);
    expect(roles).toEqual(['JUGADOR']);
  });

  it('actualiza varios campos', async () => {
    const { user } = await useCase.execute(owner, ME, {
      nombre: 'Lu', apellido: 'Gómez', fechaNacimiento: '2000-02-29',
    });
    expect([user.name, user.lastName]).toEqual(['Lu', 'Gómez']);
    expect(user.birthDate?.toISOString().slice(0, 10)).toBe('2000-02-29');
  });

  it('SADMIN edita a otro usuario', async () => {
    const { user } = await useCase.execute(sadmin, OTHER, { nombre: 'Zoe' });
    expect(user.id).toBe(OTHER);
    expect(user.name).toBe('Zoe');
  });

  it('un tercero recibe 403 exista o no la cuenta', async () => {
    await expect(useCase.execute(owner, OTHER, { nombre: 'X' })).rejects.toBeInstanceOf(NotAllowedToUpdateProfileError);
    await expect(useCase.execute(owner, MISSING, { nombre: 'X' })).rejects.toBeInstanceOf(NotAllowedToUpdateProfileError);
    expect(users.users.get(OTHER)!.name).toBe('Ana');
  });

  it('SADMIN con id inexistente recibe 404', async () => {
    await expect(useCase.execute(sadmin, MISSING, { nombre: 'X' })).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('body vacío es 400', async () => {
    expect(await fieldsOf(useCase.execute(owner, ME, {}))).toEqual(['perfil']);
  });

  it('nombre vacío, null o demasiado largo es 400', async () => {
    expect(await fieldsOf(useCase.execute(owner, ME, { nombre: '   ' }))).toEqual(['nombre']);
    expect(await fieldsOf(useCase.execute(owner, ME, { nombre: null }))).toEqual(['nombre']);
    expect(await fieldsOf(useCase.execute(owner, ME, { apellido: 'a'.repeat(121) }))).toEqual(['apellido']);
  });

  it.each(['2026-06-16', '2026-06-15', '2020-02-31', 'abc'])('fecha %s es 400', async (fecha) => {
    expect(await fieldsOf(useCase.execute(owner, ME, { fechaNacimiento: fecha }))).toEqual(['fechaNacimiento']);
  });

  it('fecha null es 400', async () => {
    expect(await fieldsOf(useCase.execute(owner, ME, { fechaNacimiento: null }))).toEqual(['fechaNacimiento']);
  });

  it('ubicación válida se guarda', async () => {
    const { user } = await useCase.execute(owner, ME, { paisId: 10, provinciaId: 20, ciudadId: 30 });
    expect([user.countryId, user.provinceId, user.cityId]).toEqual([10, 20, 30]);
  });

  it('ubicación incompleta es 400 con los campos faltantes', async () => {
    expect(await fieldsOf(useCase.execute(owner, ME, { paisId: 10 }))).toEqual(['provincia', 'ciudad']);
  });

  it('ubicación incoherente es 400 y no cambia nada', async () => {
    expect(await fieldsOf(useCase.execute(owner, ME, { paisId: 10, provinciaId: 20, ciudadId: 31 }))).toEqual(['ciudad']);
    expect(users.users.get(ME)!.cityId).toBe(3);
  });

  it('recorta espacios del nombre', async () => {
    const { user } = await useCase.execute(owner, ME, { nombre: '  Ana ' });
    expect(user.name).toBe('Ana');
  });
});
