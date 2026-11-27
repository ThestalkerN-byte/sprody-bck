import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class ListScoringTemplatesQueryDto {
  /** Filtra por deporte (el elegido en el select). Inexistente o inactivo devuelve []. */
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID(undefined, { message: 'Debe ser un UUID válido' })
  deporteId?: string;
}
