import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Validate } from 'class-validator';
import { PasswordPolicyConstraint } from './password.constraints.js';

export class ChangePasswordDto {
  /** Contraseña actual del usuario. */
  @ApiProperty({ example: 'Clave1234' })
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  contrasenaActual!: string;

  /** Nueva contraseña. Mínimo 8 caracteres, con al menos una letra y un número. Debe ser distinta de la actual. */
  @ApiProperty({ example: 'NuevaClave5678' })
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordPolicyConstraint)
  contrasenaNueva!: string;
}
