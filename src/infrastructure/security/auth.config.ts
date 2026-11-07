import { type AuthSettings } from '../../domain/auth/auth-settings.js';

export type CookieSameSite = 'lax' | 'strict' | 'none';

export interface AuthConfig {
  accessSecret: string;
  accessTtl: string;
  refreshTtlMs: number;
  resetTtlMs: number;
  cookieSecure: boolean;
  cookieSameSite: CookieSameSite;
  frontendOrigin: string;
}

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

const TTL_PATTERN = /^(\d+)([smhd])$/;
const TEST_SECRET = 'test-access-secret-0123456789';
const RESET_TTL_MS = 30 * 60 * 1000;

const TTL_UNITS: Record<string, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export function parseTtlMs(ttl: string, fallbackMs: number): number {
  const match = TTL_PATTERN.exec(ttl.trim());
  if (!match) {
    return fallbackMs;
  }

  return Number(match[1]) * TTL_UNITS[match[2]];
}

export function loadAuthConfig(): AuthConfig {
  const configuredSecret = process.env.JWT_ACCESS_SECRET?.trim() ?? '';
  const accessSecret =
    configuredSecret.length >= 16
      ? configuredSecret
      : process.env.NODE_ENV === 'test'
        ? TEST_SECRET
        : '';

  if (!accessSecret) {
    throw new Error('Falta JWT_ACCESS_SECRET (mínimo 16 caracteres).');
  }

  const accessTtl = process.env.JWT_ACCESS_TTL?.trim() || '15m';
  const refreshTtl = process.env.JWT_REFRESH_TTL?.trim() || '7d';

  if (!TTL_PATTERN.test(accessTtl) || !TTL_PATTERN.test(refreshTtl)) {
    throw new Error('JWT_ACCESS_TTL y JWT_REFRESH_TTL usan el formato 15m, 7d, 12h o 30s.');
  }

  const sameSite = process.env.COOKIE_SAMESITE?.trim().toLowerCase();
  const cookieSameSite: CookieSameSite =
    sameSite === 'strict' || sameSite === 'none' || sameSite === 'lax'
      ? sameSite
      : 'lax';

  return {
    accessSecret,
    accessTtl,
    refreshTtlMs: parseTtlMs(refreshTtl, 7 * 86_400_000),
    resetTtlMs: RESET_TTL_MS,
    cookieSecure: process.env.COOKIE_SECURE === 'true',
    cookieSameSite,
    frontendOrigin: process.env.FRONTEND_ORIGIN?.trim() || 'http://localhost:5173',
  };
}

export function toAuthSettings(config: AuthConfig): AuthSettings {
  return { resetTtlMs: config.resetTtlMs, refreshTtlMs: config.refreshTtlMs };
}
