import { passwordPolicyError } from '../../domain/auth/password-policy.js';
import { ValidationFailedError, type FieldError } from './errors.js';

export function pushRequired(errors: FieldError[], value: string, field: string): void {
  if (!value) {
    errors.push({ field, message: 'Es obligatorio' });
  }
}

export function pushMaxLength(
  errors: FieldError[],
  value: string,
  field: string,
  max: number,
): void {
  if (value && value.length > max) {
    errors.push({ field, message: `Supera el máximo de ${max} caracteres` });
  }
}

export function pushName(errors: FieldError[], value: string, field: string): void {
  pushRequired(errors, value, field);
  pushMaxLength(errors, value, field, 120);
}

export function pushPlace(errors: FieldError[], value: number | null, field: string): void {
  if (value == null) {
    errors.push({ field, message: 'Es obligatorio' });
    return;
  }
  if (!Number.isInteger(value) || value <= 0) {
    errors.push({ field, message: 'No es válido' });
  }
}

export function passwordChoiceErrors(
  password: string,
  confirmation: string,
  field: string,
): FieldError[] {
  const errors: FieldError[] = [];

  if (!password) {
    errors.push({ field, message: 'Es obligatorio' });
  } else {
    const policy = passwordPolicyError(password);
    if (policy) {
      errors.push({ field, message: policy });
    }
  }

  if (!confirmation) {
    errors.push({ field: 'confirmarContrasena', message: 'Es obligatorio' });
  } else if (password && password !== confirmation) {
    errors.push({ field: 'confirmarContrasena', message: 'Las contraseñas no coinciden' });
  }

  return errors;
}

export function parseBirthDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    return null;
  }
  return date;
}

export function parsePastBirthDate(
  errors: FieldError[],
  value: string,
  today: string,
): Date | null {
  const date = value ? parseBirthDate(value) : null;
  if (value && (!date || (formatDate(date) ?? '') >= today)) {
    errors.push({ field: 'fechaNacimiento', message: 'La fecha de nacimiento no es válida' });
    return null;
  }
  return date;
}

export function formatDate(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

export function throwIfErrors(errors: FieldError[]): void {
  if (errors.length > 0) {
    throw new ValidationFailedError(errors);
  }
}
