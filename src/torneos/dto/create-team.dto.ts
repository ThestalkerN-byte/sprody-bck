import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { SAFE_SINGLE_LINE, UNSAFE_TEXT_MESSAGE, trimString } from './create-tournament.dto.js';

export class CreateTeamDto {
  /** Nombre del equipo (se recorta; máximo 120 caracteres; único dentro del torneo sin distinguir mayúsculas). */
  @ApiProperty({ maxLength: 120, example: 'Los Pumas' })
  @Transform(trimString)
  @IsString({ message: 'Debe ser un texto' })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(120, { message: 'Supera el máximo de 120 caracteres' })
  @Matches(SAFE_SINGLE_LINE, { message: UNSAFE_TEXT_MESSAGE })
  nombre!: string;
}
