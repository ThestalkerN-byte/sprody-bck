import { User } from '../domain/abstract/users/user.js';
import { type AuthResult } from '../application/auth/auth-result.js';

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

export function toPublicUser(user: User, roles: string[]): PublicUser {
  return {
    id: user.id,
    nombre: user.name,
    apellido: user.lastName,
// oxlint-disable-next-line sprody/no-sensitive-in-presenter -- es la sesión propia del usuario (login/me): ve su propio email
    email: user.email,
    fechaNacimiento: user.birthDate ? user.birthDate.toISOString().slice(0, 10) : null,
    paisId: user.countryId,
    provinciaId: user.provinceId,
    ciudadId: user.cityId,
    roles,
    mustChangePassword: user.mustChangePassword,
  };
}

export function presentAuth(result: AuthResult): { accessToken: string; user: PublicUser } {
  return { accessToken: result.accessToken, user: toPublicUser(result.user, result.roles) };
}
