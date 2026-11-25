import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import {
  MAX_PASSWORD_LENGTH,
  TOO_LONG_MESSAGE,
} from './password.constraints.js';

export class LoginDto {
  /** Correo con el que se registró el usuario. */
  @ApiProperty({ example: 'german@example.com' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsEmail({}, { message: 'El correo no es válido' })
  email!: string;

  /** Contraseña de la cuenta. */
  @ApiProperty({ example: 'Clave1234' })
  @IsString()
  @MaxLength(MAX_PASSWORD_LENGTH, { message: TOO_LONG_MESSAGE })
  @IsNotEmpty({ message: 'Es obligatorio' })
  contrasena!: string;
}
