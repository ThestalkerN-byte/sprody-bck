import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaResponseDto } from '../../swagger/pagination-meta.response.dto.js';

export class StandingUserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Ana' })
  nombre!: string;

  @ApiProperty({ example: 'Pérez', nullable: true, type: String })
  apellido!: string | null;
}

export class StandingResponseDto {
  @ApiProperty({ example: 1, description: 'Puesto global; los empatados comparten puesto (1, 1, 3)' })
  posicion!: number;

  @ApiProperty({ type: StandingUserResponseDto })
  usuario!: StandingUserResponseDto;

  @ApiProperty({ example: 42 })
  puntos!: number;

  @ApiProperty({ example: 7 })
  aciertosExactos!: number;

  @ApiProperty({ example: 12, description: 'Acertó ganador o empate (incluye los exactos)' })
  aciertosGanador!: number;

  @ApiProperty({ example: 25 })
  pronosticosEvaluados!: number;

  @ApiProperty({ example: true })
  recibePremio!: boolean;
}

export class StandingPageResponseDto {
  @ApiProperty({ type: [StandingResponseDto] })
  data!: StandingResponseDto[];

  @ApiProperty({ type: PaginationMetaResponseDto })
  meta!: PaginationMetaResponseDto;
}
