import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { PasswordResetRepository } from '../../domain/auth/password-reset.repository.js';
import { PasswordReset } from '../../domain/password-reset/passwordReset.js';
import {
  toPasswordReset,
  type PasswordResetModel,
} from '../../domain/password-reset/passwordReset.model.js';
import { ConnectionManager } from '../database/connectionManager.js';

const RESET_COLUMNS = `
  id, usuario_id, token_hash, expira_en, usado_en, created_at
`;

@Injectable()
export class PgPasswordResetRepository extends PasswordResetRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async invalidateActive(userId: UUID, usedAt: Date): Promise<void> {
    await this.db.query(
      `UPDATE recuperaciones_password
       SET usado_en = $2
       WHERE usuario_id = $1 AND usado_en IS NULL`,
      [userId, usedAt],
    );
  }

  async insert(reset: PasswordReset): Promise<void> {
    await this.db.query(
      `INSERT INTO recuperaciones_password (usuario_id, token_hash, expira_en)
       VALUES ($1, $2, $3)`,
      [reset.userId, reset.tokenHash, reset.expiresAt],
    );
  }

  async findValidByHash(
    tokenHash: string,
    now: Date,
  ): Promise<PasswordReset | null> {
    const result = await this.db.query<PasswordResetModel>(
      // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
      `SELECT ${RESET_COLUMNS}
       FROM recuperaciones_password
       WHERE token_hash = $1 AND usado_en IS NULL AND expira_en > $2`,
      [tokenHash, now],
    );
    return result.rows[0] ? toPasswordReset(result.rows[0]) : null;
  }

  async markUsed(id: UUID, usedAt: Date): Promise<boolean> {
    const result = await this.db.query(
      `UPDATE recuperaciones_password
       SET usado_en = $2
       WHERE id = $1 AND usado_en IS NULL AND expira_en > $2`,
      [id, usedAt],
    );
    return (result.rowCount ?? 0) > 0;
  }
}
