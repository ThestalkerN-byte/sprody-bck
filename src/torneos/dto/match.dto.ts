import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsOptional, IsUUID, ValidateIf } from 'class-validator';
import { strictBoolean } from '../../infrastructure/http/query-helpers.js';

export class CreateMatchDto {
  /** Equipo local (id de equipo del torneo). */
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Debe ser un UUID válido' })
  localId!: string;

  /** Equipo visitante (distinto del local). */
  @ApiProperty({ format: 'uuid' })
  @IsUUID('all', { message: 'Debe ser un UUID válido' })
  visitanteId!: string;

  /** Inicio del partido (ISO). Cierra los pronósticos de ese partido. Opcional. */
  @ApiPropertyOptional({ format: 'date-time', nullable: true, type: String })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString({}, { message: 'Debe ser una fecha ISO válida' })
  fecha?: string | null;
}

/** PATCH parcial: solo partidos pendientes y sin pronósticos. `fecha: null` deja el partido sin fecha. */
export class UpdateMatchDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID('all', { message: 'Debe ser un UUID válido' })
  localId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID('all', { message: 'Debe ser un UUID válido' })
  visitanteId?: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, type: String })
  @ValidateIf((_, value) => value !== undefined && value !== null)
  @IsDateString({}, { message: 'Debe ser una fecha ISO válida' })
  fecha?: string | null;
}

/** Query de `DELETE /torneos/:torneoId/partidos/:partidoId`. */
export class DeleteMatchQueryDto {
  /** Confirma borrar los pronósticos del partido (si no, un partido con pronósticos da 409). */
  @ApiPropertyOptional({ type: Boolean, default: false })
  @IsOptional()
  @Transform(strictBoolean)
  @IsBoolean({ message: 'Debe ser true o false' })
  borrarPronosticos?: boolean;
}
