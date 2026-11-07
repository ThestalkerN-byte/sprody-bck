import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const FORMATOS = ['liga', 'eliminacion', 'grupos'] as const;
export const VISIBILIDADES = ['publico', 'privado'] as const;
export const CRITERIOS_DESEMPATE = ['puntos_aciertos_fecha'] as const;

export function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class CreateTournamentDto {
  @ApiProperty({ maxLength: 150, example: 'Copa Sprody 2027' })
  @Transform(trimString)
  @IsString({ message: 'Debe ser un texto' })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(150, { message: 'Supera el máximo de 150 caracteres' })
  nombre!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID(undefined, { message: 'No es válido' })
  deporteId!: string;

  @ApiProperty({ enum: FORMATOS })
  @IsIn(FORMATOS, { message: 'No es válido' })
  formato!: (typeof FORMATOS)[number];

  @ApiProperty({ enum: VISIBILIDADES })
  @IsIn(VISIBILIDADES, { message: 'No es válida' })
  visibilidad!: (typeof VISIBILIDADES)[number];

  @ApiProperty({ minimum: 1, maximum: 100, example: 10 })
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser entre 1 y 100' })
  @Max(100, { message: 'Debe ser entre 1 y 100' })
  cantidadRondas!: number;

  @ApiPropertyOptional({ format: 'uuid', description: 'Plantilla de puntuación a copiar' })
  @IsOptional()
  @IsUUID(undefined, { message: 'No es válido' })
  plantillaId?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(120, { message: 'Supera el máximo de 120 caracteres' })
  ciudad?: string;

  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(150, { message: 'Supera el máximo de 150 caracteres' })
  complejo?: string;

  @ApiPropertyOptional({ description: 'Fecha ISO futura', example: '2027-03-01T12:00:00Z' })
  @IsOptional()
  @IsDateString({}, { message: 'Debe ser una fecha ISO válida' })
  fechaLimitePronosticos?: string;

  @ApiPropertyOptional({ enum: CRITERIOS_DESEMPATE, default: 'puntos_aciertos_fecha' })
  @IsOptional()
  @IsIn(CRITERIOS_DESEMPATE, { message: 'No es válido' })
  criterioDesempate?: (typeof CRITERIOS_DESEMPATE)[number];

  @ApiPropertyOptional({ minimum: 0, default: 0 })
  @IsOptional()
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: 'Debe ser mayor o igual a 0' })
  puestosConPremio?: number;
}
