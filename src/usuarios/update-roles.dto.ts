import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsIn } from 'class-validator';

/** Roles válidos: SADMIN, ADMIN, SUPERVISOR, JUGADOR e INVITADO. */
export const ROLE_NAMES = ['SADMIN', 'ADMIN', 'SUPERVISOR', 'JUGADOR', 'INVITADO'] as const;

export class UpdateRolesDto {
  /** Lista completa de roles que reemplaza a los actuales; no vacía y sin repetidos. */
  @ApiProperty({ enum: ROLE_NAMES, isArray: true, example: ['ADMIN'] })
  @IsArray({ message: 'Debe ser una lista de roles' })
  @ArrayNotEmpty({ message: 'Debe indicar al menos un rol' })
  @ArrayUnique({ message: 'Los roles no pueden repetirse' })
  @IsIn(ROLE_NAMES, { each: true, message: 'Algún rol no es válido' })
  roles!: string[];
}
