import { ApiProperty } from '@nestjs/swagger';

export class TeamResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Id del equipo dentro del torneo (el que usan los partidos)' })
  id!: string;

  @ApiProperty({ example: 'Los Pumas' })
  nombre!: string;
}

export class MatchResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 1, description: 'Número de fecha (jornada)' })
  jornada!: number;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  fecha!: string | null;

  @ApiProperty({ enum: ['pendiente', 'jugado'] })
  estado!: 'pendiente' | 'jugado';

  @ApiProperty({ type: TeamResponseDto })
  local!: TeamResponseDto;

  @ApiProperty({ type: TeamResponseDto })
  visitante!: TeamResponseDto;

  @ApiProperty({ nullable: true, type: Number, example: 2 })
  marcadorLocal!: number | null;

  @ApiProperty({ nullable: true, type: Number, example: 1 })
  marcadorVisitante!: number | null;

  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'Cierre de pronósticos: lo primero entre el inicio del partido y la fecha límite del torneo',
  })
  cierrePronosticos!: string | null;
}

export class MatchItemResponseDto extends MatchResponseDto {
  @ApiProperty({ description: 'Pendiente y antes del cierre, según la hora del servidor' })
  pronosticosAbiertos!: boolean;
}

export class RoundSummaryResponseDto {
  @ApiProperty({ example: 1 })
  numero!: number;

  @ApiProperty({ example: 4 })
  partidos!: number;

  @ApiProperty({ example: 4 })
  pendientes!: number;
}

export class MatchdayMetaResponseDto {
  @ApiProperty({ example: 1, description: 'Jornada devuelta' })
  jornada!: number;

  @ApiProperty({ example: 14, description: 'Cantidad de jornadas del torneo' })
  totalJornadas!: number;

  @ApiProperty({ type: [RoundSummaryResponseDto], description: 'Todas las jornadas, para el selector ◀ Fecha N ▶' })
  jornadas!: RoundSummaryResponseDto[];
}

export class MatchdayResponseDto {
  @ApiProperty({ type: [MatchItemResponseDto] })
  data!: MatchItemResponseDto[];

  @ApiProperty({ type: MatchdayMetaResponseDto })
  meta!: MatchdayMetaResponseDto;
}
