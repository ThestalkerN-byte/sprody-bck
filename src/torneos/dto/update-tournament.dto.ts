import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CRITERIOS_DESEMPATE,
  FORMATOS,
  VISIBILIDADES,
  trimString,
} from './create-tournament.dto.js';

/** PATCH parcial: todo opcional; `ciudad`, `complejo` y `fechaLimitePronosticos` aceptan null. */
export class UpdateTournamentDto {
  @ApiPropertyOptional({ maxLength: 150 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString({ message: 'Debe ser un texto' })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(150, { message: 'Supera el máximo de 150 caracteres' })
  nombre?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID(undefined, { message: 'No es válido' })
  deporteId?: string;

  @ApiPropertyOptional({ enum: FORMATOS })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(FORMATOS, { message: 'No es válido' })
  formato?: (typeof FORMATOS)[number];

  @ApiPropertyOptional({ enum: VISIBILIDADES })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(VISIBILIDADES, { message: 'No es válida' })
  visibilidad?: (typeof VISIBILIDADES)[number];

  @ApiPropertyOptional({ minimum: 1, maximum: 100 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser entre 1 y 100' })
  @Max(100, { message: 'Debe ser entre 1 y 100' })
  cantidadRondas?: number;

  @ApiPropertyOptional({ maxLength: 120, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(120, { message: 'Supera el máximo de 120 caracteres' })
  ciudad?: string | null;

  @ApiPropertyOptional({ maxLength: 150, nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(150, { message: 'Supera el máximo de 150 caracteres' })
  complejo?: string | null;

  @ApiPropertyOptional({ description: 'Fecha ISO futura', nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString({}, { message: 'Debe ser una fecha ISO válida' })
  fechaLimitePronosticos?: string | null;

  @ApiPropertyOptional({ enum: CRITERIOS_DESEMPATE })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(CRITERIOS_DESEMPATE, { message: 'No es válido' })
  criterioDesempate?: (typeof CRITERIOS_DESEMPATE)[number];

  @ApiPropertyOptional({ minimum: 0 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: 'Debe ser mayor o igual a 0' })
  puestosConPremio?: number;
}
