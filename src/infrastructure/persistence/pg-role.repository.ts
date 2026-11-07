import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { RoleRepository } from '../../domain/auth/role.repository.js';
import { ConnectionManager } from '../database/connectionManager.js';

@Injectable()
export class PgRoleRepository extends RoleRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async findNamesByUserId(userId: UUID): Promise<string[]> {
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

  async findIdByName(name: string): Promise<UUID | null> {
    const result = await this.db.query<{ id: UUID }>(
      `SELECT id FROM roles WHERE nombre = $1`,
      [name],
    );
    return result.rows[0]?.id ?? null;
  }
}
