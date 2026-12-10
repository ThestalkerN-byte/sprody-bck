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
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  ENTRY_FEE_MAX,
  ENTRY_FEE_MIN,
  ENTRY_FEE_RANGE_MESSAGE,
  TRANSFER_ALIAS_FORMAT_MESSAGE,
  TRANSFER_ALIAS_MAX_LENGTH,
  TRANSFER_ALIAS_PATTERN,
} from '../../domain/tournament/entry-fee.js';

export const FORMATOS = ['liga', 'eliminacion', 'grupos'] as const;
export const VISIBILIDADES = ['publico', 'privado'] as const;
export const CRITERIOS_DESEMPATE = ['puntos_aciertos_fecha'] as const;

export function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/** Recorta; un texto vacío o solo espacios se guarda como null (no como ""). */
export function blankToNull({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Sin caracteres de control (\p{Cc}) ni overrides/isolates bidi (U+202A–U+202E, U+2066–U+2069),
 * que permiten falsear cómo se ve un texto (por ejemplo invertirlo con U+202E).
 */
export const SAFE_SINGLE_LINE = /^[^\p{Cc}\u202A-\u202E\u2066-\u2069]*$/u;
/** Igual que SAFE_SINGLE_LINE pero permite saltos de línea (\n). */
export const SAFE_MULTI_LINE = /^(?:[^\p{Cc}\u202A-\u202E\u2066-\u2069]|\n)*$/u;
export const UNSAFE_TEXT_MESSAGE = 'Contiene caracteres no permitidos';

const presentAndNotNull = (_: object, value: unknown) => value !== undefined && value !== null;

/**
 * Costo y alias de inscripción, compartidos por el alta y la edición (en el alta también aceptan
 * null = gratis). Solo torneos privados; van juntos (lo valida la aplicación sobre el estado final).
 */
export class EntryFeeFields {
  /** Costo de inscripción en pesos enteros (1 a 999.999.999). null = gratis. Solo torneos privados. */
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: ENTRY_FEE_MIN,
    maximum: ENTRY_FEE_MAX,
    example: 5000,
  })
  @ValidateIf(presentAndNotNull)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(ENTRY_FEE_MIN, { message: ENTRY_FEE_RANGE_MESSAGE })
  @Max(ENTRY_FEE_MAX, { message: ENTRY_FEE_RANGE_MESSAGE })
  costoInscripcion?: number | null;

  /**
   * Alias BCRA (6 a 20 letras, números, punto o guion) o CBU/CVU de 22 dígitos para transferir la
   * inscripción. Se recortan los espacios de los extremos; "" o solo espacios = null. Se guarda tal
   * cual (no se pasa a minúsculas). Obligatorio si hay costo.
   */
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: TRANSFER_ALIAS_MAX_LENGTH,
    pattern: TRANSFER_ALIAS_PATTERN.source,
    example: 'torneo.sprody.mp',
  })
  @Transform(blankToNull)
  @ValidateIf(presentAndNotNull)
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(TRANSFER_ALIAS_MAX_LENGTH, { message: TRANSFER_ALIAS_FORMAT_MESSAGE })
  @Matches(TRANSFER_ALIAS_PATTERN, { message: TRANSFER_ALIAS_FORMAT_MESSAGE })
  aliasTransferencia?: string | null;
}

export class CreateTournamentDto extends EntryFeeFields {
  /** Nombre del torneo (se recorta; máximo 150 caracteres). */
  @ApiProperty({ maxLength: 150, example: 'Copa Sprody 2026' })
  @Transform(trimString)
  @IsString({ message: 'Debe ser un texto' })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(150, { message: 'Supera el máximo de 150 caracteres' })
  @Matches(SAFE_SINGLE_LINE, { message: UNSAFE_TEXT_MESSAGE })
  nombre!: string;

  /** Deporte del torneo; debe existir y estar disponible. */
  @ApiProperty({
    format: 'uuid',
    example: '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
  })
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

  /**
   * Plantilla de puntuación a copiar (de GET /plantillas?deporteId=): del sistema o propia,
   * activa y del deporte del torneo. Sin plantilla, el torneo no tiene reglas.
   */
  @ApiPropertyOptional({
    format: 'uuid',
    example: '8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5968',
  })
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

  /** Descripción del torneo (se recorta; máximo 500 caracteres; vacía se guarda como null). */
  @ApiPropertyOptional({
    maxLength: 500,
    example: 'Torneo de verano entre amigos',
  })
  @Transform(blankToNull)
  @IsOptional()
  @IsString({ message: 'Debe ser un texto' })
  @MaxLength(500, { message: 'Supera el máximo de 500 caracteres' })
  @Matches(SAFE_MULTI_LINE, { message: UNSAFE_TEXT_MESSAGE })
  descripcion?: string | null;

  /** Fecha límite (ISO 8601, debe ser futura) para cargar pronósticos. */
  @ApiPropertyOptional({ format: 'date-time', example: '2026-12-01T12:00:00Z' })
  @IsOptional()
  @IsDateString({}, { message: 'Debe ser una fecha ISO válida' })
  fechaLimitePronosticos?: string;

  /** Criterio de desempate de la tabla; por defecto `puntos_aciertos_fecha`. */
  @ApiPropertyOptional({
    enum: CRITERIOS_DESEMPATE,
    example: 'puntos_aciertos_fecha',
    default: 'puntos_aciertos_fecha',
  })
  @IsOptional()
  @IsIn(CRITERIOS_DESEMPATE, { message: 'No es válido' })
  criterioDesempate?: (typeof CRITERIOS_DESEMPATE)[number];

  /** Cantidad de puestos que reciben premio (0 o más); por defecto 0. */
  @ApiPropertyOptional({ minimum: 0, example: 3, default: 0 })
  @IsOptional()
  @IsInt({ message: 'Debe ser un entero' })
  @Min(0, { message: 'Debe ser mayor o igual a 0' })
  puestosConPremio?: number;
}
