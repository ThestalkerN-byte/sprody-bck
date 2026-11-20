import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaResponseDto } from '../../swagger/pagination-meta.response.dto.js';
import { TournamentResponseDto } from './tournament.response.dto.js';

/** Tarjeta de la grilla: el torneo más datos de lectura. */
export class TournamentCardResponseDto extends TournamentResponseDto {
  /** Nombre del deporte. */
  @ApiProperty({ example: 'Fútbol' })
  deporteNombre!: string;

  /** Cantidad de participantes confirmados. */
  @ApiProperty({ example: 24 })
  cantidadParticipantes!: number;
}

/**
 * Metadatos de la página de torneos.
 *
 * Extiende el DTO compartido y se declara en este archivo a propósito: el plugin de Swagger
 * (nest-cli.json) genera un import cuando una propiedad tiene como tipo una clase de OTRO
 * archivo, y si la ruta del proyecto tiene caracteres Unicode descompuestos (por ejemplo una
 * carpeta "año" guardada como n + tilde en macOS) arma una ruta inválida y la app no arranca
 * (ERR_MODULE_NOT_FOUND). Con la clase en el mismo archivo no se genera ese import.
 */
export class TournamentPageMetaResponseDto extends PaginationMetaResponseDto {}

export class TournamentPageResponseDto {
  @ApiProperty({ type: [TournamentCardResponseDto] })
  data!: TournamentCardResponseDto[];

  @ApiProperty({ type: TournamentPageMetaResponseDto })
  meta!: TournamentPageMetaResponseDto;
}
