import { UUID } from "crypto";

export interface AccessTokenPayload {
    sub: UUID;
    email: string;
    roles: string[];
    mustChangePassword: boolean;
    passwordUpdatedAt: string | null;
}

export interface OpaqueToken {
    token: string;
    hash: string;
}
