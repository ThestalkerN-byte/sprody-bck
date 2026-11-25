import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Validate, MaxLength } from 'class-validator';
import {
  PasswordPolicyConstraint,
  MAX_PASSWORD_LENGTH,
  TOO_LONG_MESSAGE,
} from './password.constraints.js';

export class ChangePasswordDto {
  /** Contraseña actual del usuario. */
  @ApiProperty({ example: 'Clave1234' })
  @IsString()
  @MaxLength(MAX_PASSWORD_LENGTH, { message: TOO_LONG_MESSAGE })
  @IsNotEmpty({ message: 'Es obligatorio' })
  contrasenaActual!: string;

  /** Nueva contraseña. Mínimo 8 caracteres, con al menos una letra y un número. Debe ser distinta de la actual. */
  @ApiProperty({ example: 'NuevaClave5678' })
  @IsString()
  @MaxLength(MAX_PASSWORD_LENGTH, { message: TOO_LONG_MESSAGE })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordPolicyConstraint)
  contrasenaNueva!: string;
}
