import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  Pool,
  type PoolClient,
  type QueryResult,
  type QueryResultRow,
} from 'pg';
import { loadDatabaseConfig, type DatabaseConfig } from './database.config.js';

const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 1000;

@Injectable()
export class ConnectionManager implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ConnectionManager.name);
  private pool?: Pool;

  async onModuleInit(): Promise<void> {
    await this.connect(loadDatabaseConfig());
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end();
    this.pool = undefined;
  }

  async query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    return this.getPool().query<T>(sql, params);
  }

  async withTransaction<T>(
    operation: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.getPool().connect();

    try {
      await client.query('BEGIN');
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        const message =
          rollbackError instanceof Error
            ? rollbackError.message
            : String(rollbackError);
        this.logger.warn(`No se pudo revertir la transacción: ${message}`);
      }
      throw error;
    } finally {
      client.release();
    }
  }

  private async connect(config: DatabaseConfig): Promise<void> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const pool = new Pool({
        host: config.host,
        port: config.port,
        database: config.database,
        user: config.user,
        password: config.password,
        max: config.poolMax,
        connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 30000,
        statement_timeout: config.statementTimeoutMs,
        options: '-c search_path=public',
      });

      try {
        await pool.query('SELECT 1');
        this.pool = pool;
        this.logger.log(
          `Conectado a PostgreSQL ${config.database} en ${config.host}:${config.port}`,
        );
        return;
      } catch (error) {
        lastError = error;
        await pool.end();
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Intento ${attempt} de ${MAX_ATTEMPTS} falló al conectar con PostgreSQL: ${message}`,
        );

        if (attempt < MAX_ATTEMPTS) {
          await this.sleep(RETRY_DELAY_MS);
        }
      }
    }

    throw lastError;
  }

  private getPool(): Pool {
    if (!this.pool) {
      throw new Error('La base de datos no está conectada.');
    }

    return this.pool;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
