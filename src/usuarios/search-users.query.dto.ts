import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { MAX_USER_SEARCH_LIMIT } from '../application/users/search-users.js';
import { blankToUndefined } from '../infrastructure/http/query-helpers.js';

export class SearchUsersQueryDto {
  /** Texto a buscar (obligatorio, 3 a 100 caracteres; se recorta). */
  @ApiProperty({
    minLength: 3,
    maxLength: 100,
    example: 'Juan Pé',
    description:
      'SADMIN: parte del email, nombre o apellido. ADMIN: email completo o comienzo de "nombre apellido".',
  })
  @Transform(blankToUndefined)
  @IsString({ message: 'Debe ser un texto' })
  @MinLength(3, { message: 'Debe tener al menos 3 caracteres' })
  @MaxLength(100, { message: 'Supera el máximo de 100 caracteres' })
  busqueda!: string;

  /** Máximo de resultados (ADMIN se recorta a 10). */
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_USER_SEARCH_LIMIT, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: `Debe ser entre 1 y ${MAX_USER_SEARCH_LIMIT}` })
  @Max(MAX_USER_SEARCH_LIMIT, { message: `Debe ser entre 1 y ${MAX_USER_SEARCH_LIMIT}` })
  limit: number = 10;
}
