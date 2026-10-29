import type { UUID } from 'crypto';
import { TokenService } from './token.service.js';
import type { AuthConfig } from './auth.config.js';

describe('TokenService', () => {
  const tokens = new TokenService(testConfig());
  const userId = '11111111-1111-4111-8111-111111111111' as UUID;

  it('firma y verifica el access token', () => {
    const token = tokens.signAccess({
      sub: userId,
      email: 'ana@sprody.test',
      roles: ['jugador'],
      mustChangePassword: true,
      passwordUpdatedAt: null,
    });

    expect(tokens.verifyAccess(token)).toMatchObject({
      sub: userId,
      email: 'ana@sprody.test',
      roles: ['jugador'],
      mustChangePassword: true,
      passwordUpdatedAt: null,
    });
  });

  it('guarda el refresh como hash', () => {
    const opaque = tokens.createOpaqueToken();

    expect(tokens.hashOpaque(opaque.token)).toBe(opaque.hash);
    expect(opaque.hash).not.toBe(opaque.token);
  });
});

function testConfig(): AuthConfig {
  return {
    accessSecret: 'test-access-secret-0123456789',
    accessTtl: '15m',
    refreshTtlMs: 1000,
    resetTtlMs: 1000,
    cookieSecure: false,
    cookieSameSite: 'lax',
    frontendOrigin: 'http://localhost:5173',
  };
}
