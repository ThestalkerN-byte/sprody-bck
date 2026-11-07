import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  type AccessTokenPayload,
  type OpaqueToken,
} from '../../domain/auth/access-token.js';
import { TokenIssuer } from '../../domain/auth/token-issuer.js';
import { AUTH_CONFIG, type AuthConfig } from './auth.config.js';

interface AccessTokenClaims {
  sub: string;
  email: string;
  roles: string[];
  mustChangePassword: boolean;
  passwordUpdatedAt: string | null;
}

@Injectable()
export class TokenService extends TokenIssuer {
  private readonly jwt: JwtService;

  constructor(@Inject(AUTH_CONFIG) private readonly config: AuthConfig) {
    super();
    this.jwt = new JwtService({
      secret: config.accessSecret,
      signOptions: {
        expiresIn: config.accessTtl as unknown as number,
      },
    });
  }

  signAccess(payload: AccessTokenPayload): string {
    const claims: AccessTokenClaims = {
      sub: payload.sub,
      email: payload.email,
      roles: payload.roles,
      mustChangePassword: payload.mustChangePassword,
      passwordUpdatedAt: payload.passwordUpdatedAt,
    };

    return this.jwt.sign(claims, {
      expiresIn: this.config.accessTtl as unknown as number,
    });
  }

  verifyAccess(token: string): AccessTokenPayload {
    const decoded = this.jwt.verify<AccessTokenClaims>(token);

    if (
      typeof decoded.sub !== 'string' ||
      typeof decoded.email !== 'string' ||
      !Array.isArray(decoded.roles) ||
      typeof decoded.mustChangePassword !== 'boolean' ||
      !(decoded.passwordUpdatedAt === null || typeof decoded.passwordUpdatedAt === 'string')
    ) {
      throw new Error('Token inválido');
    }

    return {
      sub: decoded.sub as AccessTokenPayload['sub'],
      email: decoded.email,
      roles: decoded.roles.filter((role): role is string => typeof role === 'string'),
      mustChangePassword: decoded.mustChangePassword,
      passwordUpdatedAt: decoded.passwordUpdatedAt,
    };
  }

  createOpaqueToken(): OpaqueToken {
    const token = randomBytes(32).toString('base64url');
    return { token, hash: this.hashOpaque(token) };
  }

  hashOpaque(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
