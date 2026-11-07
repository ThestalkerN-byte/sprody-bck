import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  Min,
  Validate,
} from 'class-validator';
import {
  PasswordPolicyConstraint,
  PasswordsMatchConstraint,
} from './password.constraints.js';

export function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export function toPlaceId({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null || value === '') {
    return value;
  }

  if (typeof value === 'string' && /^[1-9]\d*$/.test(value.trim())) {
    return Number(value.trim());
  }

  return value;
}

export class RegisterDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(120)
  nombre!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(120)
  apellido!: string;

  @Transform(trimString)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsEmail({}, { message: 'El correo no es válido' })
  @MaxLength(255)
  email!: string;

  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  paisId!: number;

  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  provinciaId!: number;

  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  ciudadId!: number;

  @Transform(trimString)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La fecha de nacimiento no es válida',
  })
  fechaNacimiento!: string;

  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordPolicyConstraint)
  contrasena!: string;

  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordsMatchConstraint, ['contrasena'])
  confirmarContrasena!: string;
}
