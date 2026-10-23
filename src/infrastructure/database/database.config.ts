export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  poolMax: number;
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

  return {
    host: env.DB_HOST!.trim(),
    port,
    database: env.DB_NAME!.trim(),
    user: env.DB_USER!.trim(),
    password: env.DB_PASSWORD ?? '',
    poolMax,
  };
}
