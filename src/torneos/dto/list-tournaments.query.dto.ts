import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { VISIBILIDADES } from './create-tournament.dto.js';
import { MAX_PAGE, blankToUndefined, strictBoolean } from '../../infrastructure/http/query-helpers.js';

export const MAX_LIMIT = 50;
export { MAX_PAGE, blankToUndefined, strictBoolean };

export class ListTournamentsQueryDto {
  /** Página (1-based). */
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser mayor o igual a 1' })
  @Max(MAX_PAGE, { message: `Debe ser menor o igual a ${MAX_PAGE}` })
  page: number = 1;

  /** Cantidad de torneos por página. */
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_LIMIT, default: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: `Debe ser entre 1 y ${MAX_LIMIT}` })
  @Max(MAX_LIMIT, { message: `Debe ser entre 1 y ${MAX_LIMIT}` })
  limit: number = 12;

  /** Texto a buscar en nombre o descripción (3 a 100 caracteres, mínimo del índice trigram; vacío se ignora). */
  @ApiPropertyOptional({ minLength: 3, maxLength: 100, example: 'copa' })
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString({ message: 'Debe ser un texto' })
  @MinLength(3, { message: 'Debe tener al menos 3 caracteres' })
  @MaxLength(100, { message: 'Supera el máximo de 100 caracteres' })
  busqueda?: string;

  /** Filtra por ciudad (contiene, sin distinguir mayúsculas; 2 a 120 caracteres; vacío se ignora). */
  @ApiPropertyOptional({ minLength: 2, maxLength: 120, example: 'Buenos Aires' })
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString({ message: 'Debe ser un texto' })
  @MinLength(2, { message: 'Debe tener al menos 2 caracteres' })
  @MaxLength(120, { message: 'Supera el máximo de 120 caracteres' })
  ciudad?: string;

  /** Filtra por deporte. */
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID(undefined, { message: 'Debe ser un UUID válido' })
  deporteId?: string;

  /** Filtra por visibilidad. */
  @ApiPropertyOptional({ enum: VISIBILIDADES })
  @IsOptional()
  @IsIn(VISIBILIDADES, { message: 'No es válido' })
  tipo?: (typeof VISIBILIDADES)[number];

  /** Solo torneos donde el usuario autenticado es organizador, supervisor o participante. Requiere sesión. */
  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(strictBoolean)
  @IsBoolean({ message: 'Debe ser true o false' })
  soloMisTorneos?: boolean;

  /** Todos los torneos sin restricción (solo SADMIN). Excluyente con soloMisTorneos. */
  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(strictBoolean)
  @IsBoolean({ message: 'Debe ser true o false' })
  todos?: boolean;
}
