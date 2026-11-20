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
  /** Nombre del torneo (se recorta; máximo 150 caracteres). */
  @ApiProperty({ maxLength: 150, example: 'Copa Sprody 2026' })
  @Transform(trimString)
  @IsString({ message: 'Debe ser un texto' })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(150, { message: 'Supera el máximo de 150 caracteres' })
  nombre!: string;

  /** Deporte del torneo; debe existir y estar disponible. */
  @ApiProperty({ format: 'uuid', example: '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e' })
  @IsUUID(undefined, { message: 'No es válido' })
  deporteId!: string;

  /** Formato de competencia. */
  @ApiProperty({ enum: FORMATOS, example: 'liga' })
  @IsIn(FORMATOS, { message: 'No es válido' })
  formato!: (typeof FORMATOS)[number];

  /** Visibilidad: `publico` (ingreso directo) o `privado` (ingreso por solicitud o link de invitación). */
  @ApiProperty({ enum: VISIBILIDADES, example: 'privado' })
  @IsIn(VISIBILIDADES, { message: 'No es válida' })
  visibilidad!: (typeof VISIBILIDADES)[number];

  /** Cantidad de rondas (fechas), entre 1 y 100. */
  @ApiProperty({ minimum: 1, maximum: 100, example: 5 })
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser entre 1 y 100' })
  @Max(100, { message: 'Debe ser entre 1 y 100' })
  cantidadRondas!: number;

  /** Plantilla de puntuación a copiar; debe existir y estar disponible. */
  @ApiPropertyOptional({ format: 'uuid', example: '8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5968' })
  @IsOptional()
  @IsUUID(undefined, { message: 'No es válido' })
  plantillaId?: string;

  /** Ciudad sede del torneo (máximo 120 caracteres). */
  @ApiPropertyOptional({ maxLength: 120, example: 'Córdoba' })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(120, { message: 'Supera el máximo de 120 caracteres' })
  ciudad?: string;

  /** Complejo o predio sede del torneo (máximo 150 caracteres). */
  @ApiPropertyOptional({ maxLength: 150, example: 'Complejo Los Pinos' })
  @IsOptional()
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(150, { message: 'Supera el máximo de 150 caracteres' })
  complejo?: string;

  /** Descripción del torneo (se recorta; máximo 500 caracteres). */
  @ApiPropertyOptional({ maxLength: 500, example: 'Torneo de verano entre amigos' })
  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(500, { message: 'Supera el máximo de 500 caracteres' })
  descripcion?: string;

  /** Fecha límite (ISO 8601, debe ser futura) para cargar pronósticos. */
  @ApiPropertyOptional({ format: 'date-time', example: '2026-12-01T12:00:00Z' })
  @IsOptional()
  @IsDateString({}, { message: 'Debe ser una fecha ISO válida' })
  fechaLimitePronosticos?: string;

  /** Criterio de desempate de la tabla; por defecto `puntos_aciertos_fecha`. */
  @ApiPropertyOptional({ enum: CRITERIOS_DESEMPATE, example: 'puntos_aciertos_fecha', default: 'puntos_aciertos_fecha'  })
  @IsOptional()
  @IsIn(CRITERIOS_DESEMPATE, { message: 'No es válido' })
  criterioDesempate?: (typeof CRITERIOS_DESEMPATE)[number];

  /** Cantidad de puestos que reciben premio (0 o más); por defecto 0. */
  @ApiPropertyOptional({ minimum: 0, example: 3, default: 0  })
  @IsOptional()
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: 'Debe ser mayor o igual a 0' })
  puestosConPremio?: number;
}
