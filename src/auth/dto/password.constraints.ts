import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
  type ValidationArguments,
} from 'class-validator';
import { passwordPolicyError } from '../../domain/auth/password-policy.js';

/**
 * Largo máximo de una contraseña recibida. Sin tope, una contraseña de megabytes se envía
 * completa a argon2 y consume CPU/memoria en un endpoint anónimo (DoS).
 */
export const MAX_PASSWORD_LENGTH = 128;
/** Largo máximo del token de recuperación recibido. */
export const MAX_RESET_TOKEN_LENGTH = 256;
export const TOO_LONG_MESSAGE = 'Supera el largo máximo permitido';

@ValidatorConstraint({ name: 'passwordPolicy', async: false })
export class PasswordPolicyConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && passwordPolicyError(value) === null;
  }

  defaultMessage(): string {
    return 'Debe tener al menos 8 caracteres, una letra y un número';
  }
}

@ValidatorConstraint({ name: 'passwordsMatch', async: false })
export class PasswordsMatchConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments): boolean {
    const related = (args.object as Record<string, unknown>)[args.constraints[0]];
    return typeof value === 'string' && value === related;
  }

  defaultMessage(): string {
    return 'Las contraseñas no coinciden';
  }
}
