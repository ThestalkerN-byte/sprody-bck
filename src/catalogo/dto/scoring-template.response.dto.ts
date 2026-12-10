import { ApiProperty } from '@nestjs/swagger';

export class ScoringRulesResponseDto {
  /** Puntos por acertar el resultado exacto. */
  @ApiProperty({ example: 3 })
  resultadoExacto!: number;

  /** Puntos por acertar ganador o empate sin el resultado exacto (no es acumulativo). */
  @ApiProperty({ example: 1 })
  aciertoGanador!: number;
}

export class ScoringTemplateResponseDto {
  /** Identificador de la plantilla (generado por la base: no es fijo entre ambientes). */
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  deporteId!: string;

  @ApiProperty({ example: 'Clásica' })
  nombre!: string;

  @ApiProperty({
    nullable: true,
    type: String,
    example: '3 puntos por resultado exacto; 1 por acertar ganador o empate.',
  })
  descripcion!: string | null;

  /** `sistema` (para todos) o `personalizada` (de un organizador). */
  @ApiProperty({ enum: ['sistema', 'personalizada'], example: 'sistema' })
  tipo!: 'sistema' | 'personalizada';

  /** Dueño de una personalizada; null en las del sistema. Para un ADMIN es null o su propio id. */
  @ApiProperty({ format: 'uuid', nullable: true, type: String, example: null })
  organizadorId!: string | null;

  @ApiProperty({ type: ScoringRulesResponseDto })
  reglas!: ScoringRulesResponseDto;
}
