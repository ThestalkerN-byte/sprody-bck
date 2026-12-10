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
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  EntryFeeFields,
  CRITERIOS_DESEMPATE,
  FORMATOS,
  VISIBILIDADES,
  SAFE_MULTI_LINE,
  SAFE_SINGLE_LINE,
  UNSAFE_TEXT_MESSAGE,
  blankToNull,
  trimString,
} from './create-tournament.dto.js';

/**
 * PATCH parcial: todo opcional; `ciudad`, `complejo`, `descripcion`, `fechaLimitePronosticos`,
 * `plantillaId` y `costoInscripcion`/`aliasTransferencia` aceptan null.
 */
export class UpdateTournamentDto extends EntryFeeFields {
  /** Nombre del torneo (se recorta; máximo 150 caracteres). */
  @ApiPropertyOptional({ maxLength: 150, example: 'Copa Sprody 2026' })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimString)
  @IsString({ message: 'Debe ser un texto' })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(150, { message: 'Supera el máximo de 150 caracteres' })
  @Matches(SAFE_SINGLE_LINE, { message: UNSAFE_TEXT_MESSAGE })
  nombre?: string;

  /** Deporte del torneo; debe existir y estar disponible. */
  @ApiPropertyOptional({
    format: 'uuid',
    example: '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID(undefined, { message: 'No es válido' })
  deporteId?: string;

  /**
   * Plantilla de puntuación: del sistema o del organizador del torneo, activa y del deporte del
   * torneo (el nuevo, si también se cambia). Re-copia sus reglas; solo sin partidos jugados (409).
   * Enviar null para dejar el torneo sin plantilla (y sin reglas).
   */
  @ApiPropertyOptional({
    format: 'uuid',
    example: '8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5968',
    nullable: true,
  })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsUUID(undefined, { message: 'No es válido' })
  plantillaId?: string | null;

  /** Formato de competencia. */
  @ApiPropertyOptional({ enum: FORMATOS, example: 'liga' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(FORMATOS, { message: 'No es válido' })
  formato?: (typeof FORMATOS)[number];

  /** Visibilidad: `publico` (ingreso directo) o `privado` (ingreso por solicitud o link de invitación). */
  @ApiPropertyOptional({ enum: VISIBILIDADES, example: 'privado' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(VISIBILIDADES, { message: 'No es válida' })
  visibilidad?: (typeof VISIBILIDADES)[number];

  /** Cantidad de rondas (fechas), entre 1 y 100. */
  @ApiPropertyOptional({ minimum: 1, maximum: 100, example: 5 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser entre 1 y 100' })
  @Max(100, { message: 'Debe ser entre 1 y 100' })
  cantidadRondas?: number;

  /** Ciudad sede del torneo (máximo 120 caracteres). Enviar null para vaciarlo. */
  @ApiPropertyOptional({ maxLength: 120, example: 'Córdoba', nullable: true })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(120, { message: 'Supera el máximo de 120 caracteres' })
  ciudad?: string | null;

  /** Complejo o predio sede del torneo (máximo 150 caracteres). Enviar null para vaciarlo. */
  @ApiPropertyOptional({
    maxLength: 150,
    example: 'Complejo Los Pinos',
    nullable: true,
  })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(150, { message: 'Supera el máximo de 150 caracteres' })
  complejo?: string | null;

  /** Descripción del torneo (máximo 500 caracteres). Enviar null, "" o solo espacios para vaciarla. */
  @ApiPropertyOptional({
    maxLength: 500,
    example: 'Torneo de verano entre amigos',
    nullable: true,
  })
  @Transform(blankToNull)
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(500, { message: 'Supera el máximo de 500 caracteres' })
  @Matches(SAFE_MULTI_LINE, { message: UNSAFE_TEXT_MESSAGE })
  descripcion?: string | null;

  /** Fecha límite (ISO 8601, debe ser futura) para cargar pronósticos. Enviar null para vaciarlo. */
  @ApiPropertyOptional({
    format: 'date-time',
    example: '2026-12-01T12:00:00Z',
    nullable: true,
  })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString({}, { message: 'Debe ser una fecha ISO válida' })
  fechaLimitePronosticos?: string | null;

  /** Criterio de desempate de la tabla. */
  @ApiPropertyOptional({
    enum: CRITERIOS_DESEMPATE,
    example: 'puntos_aciertos_fecha',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(CRITERIOS_DESEMPATE, { message: 'No es válido' })
  criterioDesempate?: (typeof CRITERIOS_DESEMPATE)[number];

  /** Cantidad de puestos que reciben premio (0 o más). */
  @ApiPropertyOptional({ minimum: 0, example: 3 })
  @ValidateIf((_, value) => value !== undefined)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: 'Debe ser mayor o igual a 0' })
  puestosConPremio?: number;
}
