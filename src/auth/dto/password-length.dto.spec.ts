import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { ChangePasswordDto } from './change-password.dto.js';
import { LoginDto } from './login.dto.js';
import { MAX_PASSWORD_LENGTH, MAX_RESET_TOKEN_LENGTH } from './password.constraints.js';
import { ResetPasswordDto } from './reset-password.dto.js';

const failing = async (cls: new () => object, plain: object) =>
  (await validate(plainToInstance(cls, plain))).map((e) => e.property);

// Sin tope, una contraseña enorme llega completa a argon2 (DoS en endpoints anónimos).
describe('largo máximo de contraseñas y tokens', () => {
  const tooLong = 'a1'.repeat(MAX_PASSWORD_LENGTH);

  it('login rechaza una contraseña mayor al máximo', async () => {
    expect(await failing(LoginDto, { email: 'ana@sprody.test', contrasena: tooLong })).toContain('contrasena');
  });

  it('cambio de contraseña rechaza ambas contraseñas largas', async () => {
    const result = await failing(ChangePasswordDto, { contrasenaActual: tooLong, contrasenaNueva: tooLong });
    expect(result).toEqual(expect.arrayContaining(['contrasenaActual', 'contrasenaNueva']));
  });

  it('reset rechaza token y contraseña largos', async () => {
    const result = await failing(ResetPasswordDto, {
      token: 'x'.repeat(MAX_RESET_TOKEN_LENGTH + 1),
      contrasena: tooLong,
      confirmarContrasena: tooLong,
    });
    expect(result).toEqual(expect.arrayContaining(['token', 'contrasena']));
  });
});
