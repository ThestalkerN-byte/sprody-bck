import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  SAFE_SINGLE_LINE,
  UNSAFE_TEXT_MESSAGE,
  trimString,
} from '../../torneos/dto/create-tournament.dto.js';
import { strictBoolean } from '../../infrastructure/http/query-helpers.js';

export const TIPOS_MARCADOR = ['goles', 'puntos', 'sets'] as const;
export type TipoMarcador = (typeof TIPOS_MARCADOR)[number];

export class CreateSportDto {
  /** Nombre único sin distinguir mayúsculas (se recorta; máximo 80). */
  @ApiProperty({ maxLength: 80, example: 'Vóley' })
  @Transform(trimString)
  @IsString({ message: 'Debe ser un texto' })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(80, { message: 'Supera el máximo de 80 caracteres' })
  @Matches(SAFE_SINGLE_LINE, { message: UNSAFE_TEXT_MESSAGE })
  nombre!: string;

  @ApiProperty({ enum: TIPOS_MARCADOR, example: 'sets' })
  @IsIn(TIPOS_MARCADOR, { message: 'Debe ser goles, puntos o sets' })
  tipoMarcador!: TipoMarcador;
}

/** PATCH parcial: todo opcional. `activo: true` reactiva un deporte dado de baja. */
export class UpdateSportDto {
  @ApiPropertyOptional({ maxLength: 80, example: 'Vóley' })
  @IsOptional()
  @Transform(trimString)
  @IsString({ message: 'Debe ser un texto' })
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(80, { message: 'Supera el máximo de 80 caracteres' })
  @Matches(SAFE_SINGLE_LINE, { message: UNSAFE_TEXT_MESSAGE })
  nombre?: string;

  @ApiPropertyOptional({ enum: TIPOS_MARCADOR })
  @IsOptional()
  @IsIn(TIPOS_MARCADOR, { message: 'Debe ser goles, puntos o sets' })
  tipoMarcador?: TipoMarcador;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @Transform(strictBoolean)
  @IsBoolean({ message: 'Debe ser true o false' })
  activo?: boolean;
}
