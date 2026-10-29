import { Argon2PasswordHasher } from './argon2-password-hasher.js';

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();

  it('guarda Argon2id y no la contraseña en claro', async () => {
    const passwordHash = await hasher.hash('Secreta1');

    expect(passwordHash.startsWith('$argon2id$')).toBe(true);
    expect(passwordHash).not.toContain('Secreta1');
    expect(await hasher.verify(passwordHash, 'Secreta1')).toBe(true);
    expect(await hasher.verify(passwordHash, 'OtraClave1')).toBe(false);
  });
});
