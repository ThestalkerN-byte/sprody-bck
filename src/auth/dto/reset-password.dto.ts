import { IsNotEmpty, IsString, Validate } from 'class-validator';
import {
  PasswordPolicyConstraint,
  PasswordsMatchConstraint,
} from './password.constraints.js';

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  token!: string;

  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordPolicyConstraint)
  contrasena!: string;

  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Validate(PasswordsMatchConstraint, ['contrasena'])
  confirmarContrasena!: string;
}
