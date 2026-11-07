import { randomUUID } from 'crypto';
import { User } from '../domain/abstract/users/user.js';
import { toPublicUser } from './auth.presenter.js';

describe('toPublicUser', () => {
  it('mapea la entidad a la forma pública en español', () => {
    const id = randomUUID();
    const user = new User(
      id,
      'Ana',
      'ana@sprody.test',
      'hash',
      true,
      true,
      null,
      'Lopez',
      new Date('2000-01-15T00:00:00.000Z'),
      11,
      24,
      100,
    );

    expect(toPublicUser(user, ['JUGADOR'])).toEqual({
      id,
      nombre: 'Ana',
      apellido: 'Lopez',
      email: 'ana@sprody.test',
      fechaNacimiento: '2000-01-15',
      paisId: 11,
      provinciaId: 24,
      ciudadId: 100,
      roles: ['JUGADOR'],
      mustChangePassword: true,
    });
  });

  it('devuelve nulos cuando faltan los datos opcionales', () => {
    const user = new User(
      randomUUID(),
      'Ana',
      'ana@sprody.test',
      'hash',
      true,
      false,
      null,
      null,
      null,
      null,
      null,
      null,
    );

    expect(toPublicUser(user, [])).toMatchObject({
      apellido: null,
      fechaNacimiento: null,
      paisId: null,
      provinciaId: null,
      ciudadId: null,
      roles: [],
      mustChangePassword: false,
    });
  });
});
