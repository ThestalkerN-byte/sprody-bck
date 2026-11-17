import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { toPlaceId, trimString } from '../auth/dto/register.dto.js';

// Campos omitidos (undefined) no se validan; null o vacío sí se rechazan.
const whenSent = (_: unknown, value: unknown) => value !== undefined;

export class UpdateProfileDto {
  /** Nombre del usuario (se recortan espacios). Máximo 120 caracteres. */
  @ApiProperty({ required: false, example: 'German' })
  @ValidateIf(whenSent)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(120)
  nombre?: string;

  /** Apellido del usuario (se recortan espacios). Máximo 120 caracteres. */
  @ApiProperty({ required: false, example: 'Campodonico' })
  @ValidateIf(whenSent)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(120)
  apellido?: string;

  /** Fecha de nacimiento en formato YYYY-MM-DD; debe ser una fecha pasada. */
  @ApiProperty({ required: false, example: '1995-05-05' })
  @ValidateIf(whenSent)
  @Transform(trimString)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La fecha de nacimiento no es válida',
  })
  fechaNacimiento?: string;

  /** Identificador del país. La ubicación se envía completa (país, provincia y ciudad) o no se envía. */
  @ApiProperty({ required: false, example: 11 })
  @ValidateIf(whenSent)
  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  paisId?: number;

  /** Identificador de la provincia; debe pertenecer al país indicado. */
  @ApiProperty({ required: false, example: 3656 })
  @ValidateIf(whenSent)
  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  provinciaId?: number;

  /** Identificador de la ciudad; debe pertenecer a la provincia indicada. */
  @ApiProperty({ required: false, example: 154321 })
  @ValidateIf(whenSent)
  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  ciudadId?: number;
}
