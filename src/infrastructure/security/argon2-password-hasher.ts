import { Injectable } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';
import { PasswordHasher } from '../../domain/auth/password-hasher.js';

const OPTIONS = {
  type: argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
} as const;

@Injectable()
export class Argon2PasswordHasher extends PasswordHasher {
  private dummy: Promise<string> | null = null;

  hash(plain: string): Promise<string> {
    return hash(plain, OPTIONS);
  }

  async verify(passwordHash: string, plain: string): Promise<boolean> {
    try {
      return await verify(passwordHash, plain);
    } catch {
      return false;
    }
  }

  dummyHash(): Promise<string> {
    this.dummy ??= this.hash('sprody-timing-placeholder');
    return this.dummy;
  }
}
