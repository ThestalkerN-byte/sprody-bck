import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Validate, MaxLength } from 'class-validator';
import {
  PasswordPolicyConstraint,
  PasswordsMatchConstraint,
  MAX_PASSWORD_LENGTH,
  MAX_RESET_TOKEN_LENGTH,
  TOO_LONG_MESSAGE,
} from './password.constraints.js';

export class ResetPasswordDto {
  /** Token de un solo uso recibido para restablecer la contraseña. */
  @ApiProperty({ example: 'f3a9c1d27b8e4a60b5d1c9e2a7f40318' })
  @IsString()
  @MaxLength(MAX_RESET_TOKEN_LENGTH, { message: TOO_LONG_MESSAGE })
  @IsNotEmpty({ message: 'Es obligatorio' })
  token!: string;

  /** Nueva contraseña. Mínimo 8 caracteres, con al menos una letra y un número. */
  @ApiProperty({ example: 'NuevaClave5678' })
  @IsString()
  @MaxLength(MAX_PASSWORD_LENGTH, { message: TOO_LONG_MESSAGE })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordPolicyConstraint)
  contrasena!: string;

  /** Repetición de la nueva contraseña; debe coincidir con `contrasena`. */
  @ApiProperty({ example: 'NuevaClave5678' })
  @IsString()
  @MaxLength(MAX_PASSWORD_LENGTH, { message: TOO_LONG_MESSAGE })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordsMatchConstraint, ['contrasena'])
  confirmarContrasena!: string;
}
