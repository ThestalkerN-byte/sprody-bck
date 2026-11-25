export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  poolMax: number;
  /** Tiempo máximo por consulta (ms); corta queries pesadas (DoS). */
  statementTimeoutMs: number;
}

const REQUIRED_KEYS = [
  'DB_HOST',
  'DB_PORT',
  'DB_NAME',
  'DB_USER',
  'DB_PASSWORD',
] as const;

export function loadDatabaseConfig(
  env: NodeJS.ProcessEnv = process.env,
): DatabaseConfig {
  const missing = REQUIRED_KEYS.filter((key) => !env[key]?.trim());

  if (missing.length > 0) {
    throw new Error(`Faltan variables de entorno: ${missing.join(', ')}`);
  }

  const port = Number(env.DB_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT debe ser un entero entre 1 y 65535');
  }

  const poolMax = env.DB_POOL_MAX?.trim() ? Number(env.DB_POOL_MAX) : 5;
  if (!Number.isInteger(poolMax) || poolMax < 1) {
    throw new Error('DB_POOL_MAX debe ser un entero mayor a 0');
  }

  const statementTimeoutMs = env.DB_STATEMENT_TIMEOUT_MS?.trim()
    ? Number(env.DB_STATEMENT_TIMEOUT_MS)
    : 5000;
  if (!Number.isInteger(statementTimeoutMs) || statementTimeoutMs < 1) {
    throw new Error('DB_STATEMENT_TIMEOUT_MS debe ser un entero mayor a 0');
  }

  return {
    host: requiredValue(env, 'DB_HOST'),
    port,
    database: requiredValue(env, 'DB_NAME'),
    user: requiredValue(env, 'DB_USER'),
    password: env.DB_PASSWORD ?? '',
    poolMax,
    statementTimeoutMs,
  };
}

/** Lee una clave ya validada en REQUIRED_KEYS (sin non-null assertion). */
function requiredValue(
  env: NodeJS.ProcessEnv,
  key: (typeof REQUIRED_KEYS)[number],
): string {
  return (env[key] ?? '').trim();
}
