import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { DuplicateEmailError } from '../../domain/auth/duplicate-email.error.js';
import {
  UserRepository,
  type UserProfilePatch,
} from '../../domain/auth/user.repository.js';
import { User } from '../../domain/abstract/users/user.js';
import {
  toUser,
  type UserModel,
} from '../../domain/abstract/users/user.model.js';
import { ConnectionManager } from '../database/connectionManager.js';
import { isUniqueViolation } from './pg-errors.js';

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  nombre: string;
  apellido: string | null;
  fecha_nacimiento: Date | string | null;
  pais_id: number | null;
  provincia_id: number | null;
  ciudad_id: number | null;
  activo: boolean;
  debe_cambiar_password: boolean;
  password_actualizado_en: Date | null;
  created_at: Date;
  updated_at: Date;
}

const USER_COLUMNS = `
  id, email, password_hash, nombre, apellido, fecha_nacimiento,
  pais_id, provincia_id, ciudad_id, activo, debe_cambiar_password,
  password_actualizado_en, created_at, updated_at
`;

@Injectable()
export class PgUserRepository extends UserRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async findByEmail(email: string): Promise<User | null> {
    const result = await this.db.query<UserRow>(
      // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
      `SELECT ${USER_COLUMNS} FROM usuarios WHERE lower(email) = lower($1)`,
      [email],
    );
    return result.rows[0] ? toUser(normalizeUserRow(result.rows[0])) : null;
  }

  async findById(id: UUID): Promise<User | null> {
    const result = await this.db.query<UserRow>(
      // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
      `SELECT ${USER_COLUMNS} FROM usuarios WHERE id = $1`,
      [id],
    );
    return result.rows[0] ? toUser(normalizeUserRow(result.rows[0])) : null;
  }

  async insert(user: User, roleId: UUID): Promise<User> {
    try {
      return await this.db.withTransaction(async (client) => {
        const result = await client.query<UserRow>(
          // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
          `INSERT INTO usuarios (
             email, password_hash, nombre, apellido, fecha_nacimiento,
             pais_id, provincia_id, ciudad_id, activo, debe_cambiar_password,
             password_actualizado_en
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11
           )
           RETURNING ${USER_COLUMNS}`,
          [
            user.email,
            user.passwordHash,
            user.name,
            user.lastName,
            toDateColumn(user.birthDate),
            user.countryId,
            user.provinceId,
            user.cityId,
            user.active,
            user.mustChangePassword,
            user.passwordUpdatedAt,
          ],
        );
        const saved = toUser(normalizeUserRow(result.rows[0]));
        await client.query(
          `INSERT INTO usuario_roles (usuario_id, rol_id) VALUES ($1, $2)`,
          [saved.id, roleId],
        );
        return saved;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DuplicateEmailError();
      }
      throw error;
    }
  }

  async updatePassword(
    id: UUID,
    passwordHash: string,
    mustChangePassword: boolean,
    passwordUpdatedAt: Date,
  ): Promise<void> {
    await this.db.query(
      `UPDATE usuarios
       SET password_hash = $2,
           debe_cambiar_password = $3,
           password_actualizado_en = $4
       WHERE id = $1`,
      [id, passwordHash, mustChangePassword, passwordUpdatedAt],
    );
  }

  async updateProfile(id: UUID, patch: UserProfilePatch): Promise<User | null> {
    const columns: Array<[string, unknown]> = [
      ['nombre', patch.name],
      ['apellido', patch.lastName],
      ['fecha_nacimiento', patch.birthDate ? toDateColumn(patch.birthDate) : undefined],
      ['pais_id', patch.countryId],
      ['provincia_id', patch.provinceId],
      ['ciudad_id', patch.cityId],
    ];
    const present = columns.filter(([, value]) => value !== undefined);
    if (present.length === 0) {
      return this.findById(id);
    }
    const sets = present.map(([column], index) => `${column} = $${index + 2}`);
    const result = await this.db.query<UserRow>(
      // oxlint-disable-next-line sprody/no-sql-interpolation -- UPDATE con columnas de una lista fija del código (nunca del usuario); valores por $n
      `UPDATE usuarios SET ${sets.join(', ')} WHERE id = $1 RETURNING ${USER_COLUMNS}`,
      [id, ...present.map(([, value]) => value)],
    );
    return result.rows[0] ? toUser(normalizeUserRow(result.rows[0])) : null;
  }
}

function normalizeUserRow(row: UserRow): UserModel {
  return {
    ...row,
    fecha_nacimiento: toBirthDate(row.fecha_nacimiento),
  };
}

function toBirthDate(value: Date | string | null): Date | null {
  if (value == null) {
    return null;
  }

  if (value instanceof Date) {
    return value;
  }

  return new Date(`${value.slice(0, 10)}T00:00:00.000Z`);
}

function toDateColumn(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}
