import { UUID } from 'crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { User } from '../../domain/abstract/users/user.js';
import { RoleRepository } from '../../domain/auth/role.repository.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
import { ValidationFailedError } from '../auth/errors.js';
import {
  CannotRemoveOwnSuperadminError,
  NotAllowedToUpdateRolesError,
  UserNotFoundError,
} from './errors.js';
import { UpdateUserRoles, VALID_ROLE_NAMES } from './update-user-roles.js';

const SA = '11111111-1111-4111-8111-111111111111' as UUID;
const TARGET = '22222222-2222-4222-8222-222222222222' as UUID;
const MISSING = '33333333-3333-4333-8333-333333333333' as UUID;

class FakeRoles extends RoleRepository {
  assigned = new Map<string, string[]>();
  ids = new Map(VALID_ROLE_NAMES.map((n, i) => [n, `00000000-0000-4000-8000-00000000000${i}` as UUID]));

  findNamesByUserId(userId: UUID) {
    return Promise.resolve(this.assigned.get(userId) ?? []);
  }
  findIdByName(name: string) {
    return Promise.resolve(this.ids.get(name as never) ?? null);
  }
  findIdsByNames(names: string[]) {
    return Promise.resolve(new Map(names.filter((n) => this.ids.has(n as never)).map((n) => [n, this.ids.get(n as never)!])));
  }
  replaceForUser(userId: UUID, roleIds: UUID[]) {
    const byId = new Map([...this.ids].map(([n, id]) => [id, n as string]));
    this.assigned.set(userId, roleIds.map((id) => byId.get(id)!));
    return Promise.resolve();
  }
}

class FakeUsers extends UserRepository {
  constructor(private readonly known: UUID[]) {
    super();
  }
  findById(id: UUID) {
    return Promise.resolve(
      this.known.includes(id)
        ? new User(id, 'N', `${id}@x.com`, 'h', true, false, null, null, null, null, null, null)
        : null,
    );
  }
  findByEmail = () => Promise.resolve(null);
  insert = (u: User) => Promise.resolve(u);
  updatePassword = () => Promise.resolve();
  updateProfile = () => Promise.resolve(null);
}

describe('UpdateUserRoles', () => {
  let roles: FakeRoles;
  let useCase: UpdateUserRoles;
  const sadmin = { userId: SA, roles: ['SADMIN'] };

  beforeEach(() => {
    roles = new FakeRoles();
    roles.assigned.set(TARGET, ['JUGADOR']);
    roles.assigned.set(SA, ['SADMIN', 'ADMIN']);
    useCase = new UpdateUserRoles(new FakeUsers([SA, TARGET]), roles);
  });

  it('SADMIN actualiza los roles y devuelve usuario y roles finales', async () => {
    const result = await useCase.execute(sadmin, TARGET, ['ADMIN', 'SUPERVISOR']);
    expect(result.user.id).toBe(TARGET);
    expect(result.roles.sort()).toEqual(['ADMIN', 'SUPERVISOR']);
  });

  it('reemplaza en vez de acumular', async () => {
    await useCase.execute(sadmin, TARGET, ['INVITADO']);
    expect(roles.assigned.get(TARGET)).toEqual(['INVITADO']);
  });

  it.each([['ADMIN'], ['JUGADOR']])('%s es denegado', async (role) => {
    await expect(
      useCase.execute({ userId: SA, roles: [role] }, TARGET, ['ADMIN']),
    ).rejects.toBeInstanceOf(NotAllowedToUpdateRolesError);
  });

  it('rechaza rol inválido, vacío y duplicados con campo roles', async () => {
    for (const bad of [['SUPERMAN'], [], ['ADMIN', 'ADMIN']]) {
      const error = await useCase.execute(sadmin, TARGET, bad).catch((e) => e);
      expect(error).toBeInstanceOf(ValidationFailedError);
      expect(error.errors[0].field).toBe('roles');
    }
  });

  it('usuario inexistente', async () => {
    await expect(useCase.execute(sadmin, MISSING, ['ADMIN'])).rejects.toBeInstanceOf(UserNotFoundError);
  });

  it('un SADMIN no puede quitarse SADMIN a sí mismo', async () => {
    await expect(useCase.execute(sadmin, SA, ['ADMIN'])).rejects.toBeInstanceOf(CannotRemoveOwnSuperadminError);
    expect(roles.assigned.get(SA)).toEqual(['SADMIN', 'ADMIN']);
  });

  it('puede quitarse otros roles conservando SADMIN', async () => {
    const result = await useCase.execute(sadmin, SA, ['SADMIN']);
    expect(result.roles).toEqual(['SADMIN']);
  });

  it('puede cambiar los roles de otro SADMIN', async () => {
    roles.assigned.set(TARGET, ['SADMIN']);
    const result = await useCase.execute(sadmin, TARGET, ['JUGADOR']);
    expect(result.roles).toEqual(['JUGADOR']);
  });
});
