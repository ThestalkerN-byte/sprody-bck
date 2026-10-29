import { Inject, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { parseTtlMs, AUTH_CONFIG, type AuthConfig } from './auth.config.js';

export const ACCESS_COOKIE = 'sprody_access';
export const REFRESH_COOKIE = 'sprody_refresh';

@Injectable()
export class AuthCookieWriter {
  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {}

  set(
    response: Response,
    tokens: { accessToken: string; refreshToken: string },
  ): void {
    const base = {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: this.config.cookieSameSite,
    };

    response.cookie(ACCESS_COOKIE, tokens.accessToken, {
      ...base,
      path: '/',
      maxAge: parseTtlMs(this.config.accessTtl, 15 * 60 * 1000),
    });
    response.cookie(REFRESH_COOKIE, tokens.refreshToken, {
      ...base,
      path: '/auth',
      maxAge: this.config.refreshTtlMs,
    });
  }

  clear(response: Response): void {
    const base = {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: this.config.cookieSameSite,
    };

    response.clearCookie(ACCESS_COOKIE, { ...base, path: '/' });
    response.clearCookie(REFRESH_COOKIE, { ...base, path: '/auth' });
  }
}
