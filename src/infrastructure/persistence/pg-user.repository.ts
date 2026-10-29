import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { DuplicateEmailError } from '../../domain/auth/duplicate-email.error.js';
import { UserRepository } from '../../domain/auth/user.repository.js';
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
      `SELECT ${USER_COLUMNS} FROM usuarios WHERE lower(email) = lower($1)`,
      [email],
    );
    return result.rows[0] ? toUser(normalizeUserRow(result.rows[0])) : null;
  }

  async findById(id: UUID): Promise<User | null> {
    const result = await this.db.query<UserRow>(
      `SELECT ${USER_COLUMNS} FROM usuarios WHERE id = $1`,
      [id],
    );
    return result.rows[0] ? toUser(normalizeUserRow(result.rows[0])) : null;
  }

  async findRoleNames(userId: UUID): Promise<string[]> {
    const result = await this.db.query<{ nombre: string }>(
      `SELECT r.nombre
       FROM usuario_roles ur
       INNER JOIN roles r ON r.id = ur.rol_id
       WHERE ur.usuario_id = $1
       ORDER BY r.nombre`,
      [userId],
    );
    return result.rows.map((row) => row.nombre);
  }

  async insert(user: User, roleId: UUID): Promise<User> {
    try {
      return await this.db.withTransaction(async (client) => {
        const result = await client.query<UserRow>(
          `INSERT INTO usuarios (
             id, email, password_hash, nombre, apellido, fecha_nacimiento,
             pais_id, provincia_id, ciudad_id, activo, debe_cambiar_password,
             password_actualizado_en
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12
           )
           RETURNING ${USER_COLUMNS}`,
          [
            user.id,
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
        await client.query(
          `INSERT INTO usuario_roles (usuario_id, rol_id) VALUES ($1, $2)`,
          [user.id, roleId],
        );
        return toUser(normalizeUserRow(result.rows[0]));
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
