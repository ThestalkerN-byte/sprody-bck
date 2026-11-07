import { ApiProperty } from '@nestjs/swagger';

/** Opción geográfica (país, provincia o ciudad). */
export class GeoOptionResponseDto {
  /** Identificador del lugar. */
  @ApiProperty({ example: 11 })
  id!: number;

  /** Nombre del lugar. */
  @ApiProperty({ example: 'Argentina' })
  nombre!: string;
}
