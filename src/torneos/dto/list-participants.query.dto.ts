import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { MAX_PAGE, blankToUndefined } from '../../infrastructure/http/query-helpers.js';

export const MAX_PARTICIPANTS_LIMIT = 100;

export class ListParticipantsQueryDto {
  /** Página (1-based). */
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser mayor o igual a 1' })
  @Max(MAX_PAGE, { message: `Debe ser menor o igual a ${MAX_PAGE}` })
  page: number = 1;

  /** Filas por página. */
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PARTICIPANTS_LIMIT, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: `Debe ser entre 1 y ${MAX_PARTICIPANTS_LIMIT}` })
  @Max(MAX_PARTICIPANTS_LIMIT, { message: `Debe ser entre 1 y ${MAX_PARTICIPANTS_LIMIT}` })
  limit: number = 20;

  /** Parte del nombre, apellido o email (3 a 100 caracteres; vacío se ignora). */
  @ApiPropertyOptional({ minLength: 3, maxLength: 100, example: 'juan@' })
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString({ message: 'Debe ser un texto' })
  @MinLength(3, { message: 'Debe tener al menos 3 caracteres' })
  @MaxLength(100, { message: 'Supera el máximo de 100 caracteres' })
  busqueda?: string;
}
