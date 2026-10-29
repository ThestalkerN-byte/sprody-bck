import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

const FIELD_NAMES: Record<string, string> = {
  paisId: 'pais',
  provinciaId: 'provincia',
  ciudadId: 'ciudad',
};

export function validationExceptionFactory(
  validationErrors: ValidationError[],
): BadRequestException {
  return new BadRequestException({
    statusCode: 400,
    message: 'Datos inválidos',
    errors: flatten(validationErrors),
  });
}

function flatten(
  validationErrors: ValidationError[],
): Array<{ field: string; message: string }> {
  const errors: Array<{ field: string; message: string }> = [];

  for (const error of validationErrors) {
    if (error.constraints) {
      errors.push({
        field: FIELD_NAMES[error.property] ?? error.property,
        message: messageFor(error),
      });
    }

    if (error.children?.length) {
      errors.push(...flatten(error.children));
    }
  }

  return errors;
}

function messageFor(error: ValidationError): string {
  if (isEmpty(error.value)) {
    return 'Es obligatorio';
  }

  const constraints = error.constraints ?? {};
  return (
    constraints.passwordPolicy ??
    constraints.passwordsMatch ??
    constraints.isEmail ??
    constraints.isUuid ??
    constraints.matches ??
    constraints.maxLength ??
    Object.values(constraints)[0]
  );
}

function isEmpty(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'string' && value.trim() === '')
  );
}
