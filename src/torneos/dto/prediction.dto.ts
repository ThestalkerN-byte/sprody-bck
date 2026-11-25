import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_BULK_PREDICTIONS } from '../../application/tournaments/upsert-predictions-bulk.js';
import { MAX_ROUNDS } from '../../application/tournaments/tournament-fields.js';

/** Tope de goles/puntos por equipo en un pronóstico o resultado (acota la entrada). */
export const MAX_SCORE = 99;

export class UpsertPredictionDto {
  @ApiProperty({ minimum: 0, maximum: MAX_SCORE, example: 2 })
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  @Max(MAX_SCORE, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  marcadorLocal!: number;

  @ApiProperty({ minimum: 0, maximum: MAX_SCORE, example: 1 })
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  @Max(MAX_SCORE, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  marcadorVisitante!: number;

  /** Solo un supervisor de este torneo: carga el pronóstico a nombre de ese participante. */
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('all', { message: 'Debe ser un UUID válido' })
  usuarioId?: string;
}

export class BulkPredictionItemDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Debe ser un UUID válido' })
  partidoId!: string;

  @ApiProperty({ minimum: 0, maximum: MAX_SCORE, example: 2 })
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  @Max(MAX_SCORE, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  marcadorLocal!: number;

  @ApiProperty({ minimum: 0, maximum: MAX_SCORE, example: 1 })
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  @Max(MAX_SCORE, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  marcadorVisitante!: number;
}

export class BulkPredictionDto {
  /** Entre 1 y 50 pronósticos, sin partidos repetidos. Todo o nada. */
  @ApiProperty({ type: [BulkPredictionItemDto], minItems: 1, maxItems: MAX_BULK_PREDICTIONS })
  @IsArray({ message: 'Debe ser una lista' })
  @ArrayMinSize(1, { message: 'Debe tener al menos un pronóstico' })
  @ArrayMaxSize(MAX_BULK_PREDICTIONS, {
    message: `Debe tener como máximo ${MAX_BULK_PREDICTIONS} pronósticos`,
  })
  @ArrayUnique((item: BulkPredictionItemDto) => item?.partidoId, {
    message: 'Hay partidos repetidos',
  })
  @ValidateNested({ each: true })
  @Type(() => BulkPredictionItemDto)
  pronosticos!: BulkPredictionItemDto[];
}

export class MyPredictionsQueryDto {
  /** Número de fecha (jornada). Sin valor: todos los partidos del torneo (hasta 500). */
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_ROUNDS, example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser mayor o igual a 1' })
  @Max(MAX_ROUNDS, { message: `Debe ser menor o igual a ${MAX_ROUNDS}` })
  jornada?: number;
}

export class MatchResultDto {
  @ApiProperty({ minimum: 0, maximum: MAX_SCORE, example: 2 })
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  @Max(MAX_SCORE, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  marcadorLocal!: number;

  @ApiProperty({ minimum: 0, maximum: MAX_SCORE, example: 1 })
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  @Max(MAX_SCORE, { message: `Debe ser entre 0 y ${MAX_SCORE}` })
  marcadorVisitante!: number;
}
