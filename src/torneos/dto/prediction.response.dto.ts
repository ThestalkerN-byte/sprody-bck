import { ApiProperty } from '@nestjs/swagger';
import { MatchResponseDto } from './fixture.response.dto.js';

export class PredictionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  partidoId!: string;

  @ApiProperty({ example: 2 })
  marcadorLocal!: number;

  @ApiProperty({ example: 1 })
  marcadorVisitante!: number;

  @ApiProperty({ nullable: true, type: Number, example: null, description: 'Se completa al cargarse el resultado' })
  puntosObtenidos!: number | null;

  @ApiProperty({ description: 'Lo cargó un supervisor a nombre del jugador' })
  cargadoPorSupervisor!: boolean;

  @ApiProperty({ format: 'date-time' })
  actualizadoEn!: string;

  @ApiProperty({ description: 'true si se creó en este pedido; false si se editó o no cambió' })
  creado!: boolean;
}

export class BulkPredictionResponseDto {
  @ApiProperty({ type: [PredictionResponseDto] })
  items!: PredictionResponseDto[];
}

export class MyPredictionRowResponseDto {
  @ApiProperty({ type: MatchResponseDto })
  partido!: MatchResponseDto;

  @ApiProperty({ type: PredictionResponseDto, nullable: true })
  pronostico!: PredictionResponseDto | null;

  @ApiProperty({ description: 'El partido ya no acepta pronósticos (jugado o pasado el cierre)' })
  cerrado!: boolean;
}

export class MyPredictionsResponseDto {
  @ApiProperty({ type: [MyPredictionRowResponseDto] })
  items!: MyPredictionRowResponseDto[];
}

export class MatchResultResponseDto {
  @ApiProperty({ type: MatchResponseDto })
  partido!: MatchResponseDto;

  @ApiProperty({ example: 12, description: 'Pronósticos del partido puntuados' })
  pronosticosEvaluados!: number;

  @ApiProperty({ example: 8, description: 'Filas de la tabla de posiciones que cambiaron' })
  posicionesActualizadas!: number;

  @ApiProperty({ description: 'true si el partido ya tenía otro resultado cargado' })
  correccion!: boolean;
}
