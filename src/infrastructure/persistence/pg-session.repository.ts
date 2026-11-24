import { Injectable } from '@nestjs/common';
import { UUID } from 'crypto';
import { SessionRepository } from '../../domain/auth/session.repository.js';
import { Session } from '../../domain/session/session.js';
import {
  toSession,
  type SessionModel,
} from '../../domain/session/session.model.js';
import { ConnectionManager } from '../database/connectionManager.js';

const SESSION_COLUMNS = `
  id, usuario_id, refresh_token_hash, expira_en, revocada_en, created_at
`;

@Injectable()
export class PgSessionRepository extends SessionRepository {
  constructor(private readonly db: ConnectionManager) {
    super();
  }

  async insert(session: Session): Promise<void> {
    await this.db.query(
      `INSERT INTO sesiones (usuario_id, refresh_token_hash, expira_en)
       VALUES ($1, $2, $3)`,
      [session.userId, session.refreshTokenHash, session.expiresAt],
    );
  }

  async revokeByHash(refreshTokenHash: string, revokedAt: Date): Promise<void> {
    await this.db.query(
      `UPDATE sesiones
       SET revocada_en = $2
       WHERE refresh_token_hash = $1 AND revocada_en IS NULL`,
      [refreshTokenHash, revokedAt],
    );
  }

  async consumeValid(
    refreshTokenHash: string,
    now: Date,
  ): Promise<Session | null> {
    const result = await this.db.query<SessionModel>(
      // oxlint-disable-next-line sprody/no-sql-interpolation -- constante de columnas definida en este archivo; valores por $n
      `UPDATE sesiones
       SET revocada_en = $2
       WHERE refresh_token_hash = $1
         AND revocada_en IS NULL
         AND expira_en > $2
       RETURNING ${SESSION_COLUMNS}`,
      [refreshTokenHash, now],
    );
    return result.rows[0] ? toSession(result.rows[0]) : null;
  }

  async revokeAllForUser(userId: UUID, revokedAt: Date): Promise<void> {
    await this.db.query(
      `UPDATE sesiones
       SET revocada_en = $2
       WHERE usuario_id = $1 AND revocada_en IS NULL`,
      [userId, revokedAt],
    );
  }
}
