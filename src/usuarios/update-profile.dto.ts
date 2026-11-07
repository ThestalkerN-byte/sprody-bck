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
  @ValidateIf(whenSent)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(120)
  nombre?: string;

  @ValidateIf(whenSent)
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Es obligatorio' })
  @MaxLength(120)
  apellido?: string;

  @ValidateIf(whenSent)
  @Transform(trimString)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La fecha de nacimiento no es válida',
  })
  fechaNacimiento?: string;

  @ValidateIf(whenSent)
  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  paisId?: number;

  @ValidateIf(whenSent)
  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  provinciaId?: number;

  @ValidateIf(whenSent)
  @Transform(toPlaceId)
  @IsNotEmpty({ message: 'Es obligatorio' })
  @IsInt({ message: 'No es válido' })
  @Min(1, { message: 'No es válido' })
  ciudadId?: number;
}
