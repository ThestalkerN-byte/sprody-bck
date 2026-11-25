import { ApiProperty } from '@nestjs/swagger';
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
  MAX_PASSWORD_LENGTH,
  TOO_LONG_MESSAGE,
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
  /** Nombre del jugador (máx. 120 caracteres). */
  @ApiProperty({ example: 'German' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(120)
  nombre!: string;

  /** Apellido del jugador (máx. 120 caracteres). */
  @ApiProperty({ example: 'Campodonico' })
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(120)
  apellido!: string;

  /** Correo electrónico, único en el sistema (máx. 255 caracteres). */
  @ApiProperty({ example: 'german@example.com' })
  @Transform(trimString)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsEmail({}, { message: 'El correo no es válido' })
  @MaxLength(255)
  email!: string;

  /** Id del país (entero positivo). */
  @ApiProperty({ example: 11 })
  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  paisId!: number;

  /** Id de la provincia (entero positivo). */
  @ApiProperty({ example: 3656 })
  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  provinciaId!: number;

  /** Id de la ciudad (entero positivo). */
  @ApiProperty({ example: 154321 })
  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  ciudadId!: number;

  /** Fecha de nacimiento en formato YYYY-MM-DD. */
  @ApiProperty({ example: '1995-05-05' })
  @Transform(trimString)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La fecha de nacimiento no es válida',
  })
  fechaNacimiento!: string;

  /** Contraseña. Mínimo 8 caracteres, con al menos una letra y un número. */
  @ApiProperty({ example: 'Clave1234' })
  @IsString()
  @MaxLength(MAX_PASSWORD_LENGTH, { message: TOO_LONG_MESSAGE })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordPolicyConstraint)
  contrasena!: string;

  /** Repetición de la contraseña; debe coincidir con `contrasena`. */
  @ApiProperty({ example: 'Clave1234' })
  @IsString()
  @MaxLength(MAX_PASSWORD_LENGTH, { message: TOO_LONG_MESSAGE })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordsMatchConstraint, ['contrasena'])
  confirmarContrasena!: string;
}
