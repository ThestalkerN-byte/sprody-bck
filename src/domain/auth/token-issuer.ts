import { type AccessTokenPayload, type OpaqueToken } from './access-token.js';

export abstract class TokenIssuer {
    abstract signAccess(payload: AccessTokenPayload): string;
    abstract verifyAccess(token: string): AccessTokenPayload;
    abstract createOpaqueToken(): OpaqueToken;
    abstract hashOpaque(token: string): string;
}
