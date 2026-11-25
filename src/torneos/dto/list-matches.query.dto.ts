import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { MAX_ROUNDS } from '../../application/tournaments/tournament-fields.js';

export class ListMatchesQueryDto {
  /** Número de fecha (jornada). Sin valor: la primera con partidos pendientes. */
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_ROUNDS, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser mayor o igual a 1' })
  @Max(MAX_ROUNDS, { message: `Debe ser menor o igual a ${MAX_ROUNDS}` })
  jornada?: number;
}
