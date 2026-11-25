import { loadDatabaseConfig } from './database.config.js';

const validEnv = {
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_NAME: 'sprody',
  DB_USER: 'postgres',
  DB_PASSWORD: 'secret',
};

describe('loadDatabaseConfig', () => {
  it('lee la configuración completa y usa un pool de 5', () => {
    expect(loadDatabaseConfig(validEnv)).toEqual({
      host: 'localhost',
      port: 5432,
      database: 'sprody',
      user: 'postgres',
      password: 'secret',
      poolMax: 5,
      statementTimeoutMs: 5000,
    });
  });

  it('acepta DB_POOL_MAX', () => {
    expect(loadDatabaseConfig({ ...validEnv, DB_POOL_MAX: '3' }).poolMax).toBe(
      3,
    );
  });

  it('rechaza las variables que faltan en un solo mensaje', () => {
    expect(() =>
      loadDatabaseConfig({
        ...validEnv,
        DB_HOST: ' ',
        DB_PASSWORD: '',
      }),
    ).toThrow('Faltan variables de entorno: DB_HOST, DB_PASSWORD');
  });

  it('rechaza un puerto inválido', () => {
    expect(() => loadDatabaseConfig({ ...validEnv, DB_PORT: 'abc' })).toThrow(
      'DB_PORT debe ser un entero entre 1 y 65535',
    );
  });

  it('rechaza un tamaño de pool inválido', () => {
    expect(() => loadDatabaseConfig({ ...validEnv, DB_POOL_MAX: '0' })).toThrow(
      'DB_POOL_MAX debe ser un entero mayor a 0',
    );
  });

  it('lee DB_STATEMENT_TIMEOUT_MS y rechaza valores inválidos', () => {
    expect(
      loadDatabaseConfig({ ...validEnv, DB_STATEMENT_TIMEOUT_MS: '2000' })
        .statementTimeoutMs,
    ).toBe(2000);
    expect(() =>
      loadDatabaseConfig({ ...validEnv, DB_STATEMENT_TIMEOUT_MS: '0' }),
    ).toThrow('DB_STATEMENT_TIMEOUT_MS');
  });
});
