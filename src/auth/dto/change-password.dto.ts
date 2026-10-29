import { IsNotEmpty, IsString, Validate } from 'class-validator';
import { PasswordPolicyConstraint } from './password.constraints.js';

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  contrasenaActual!: string;

  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordPolicyConstraint)
  contrasenaNueva!: string;
}
