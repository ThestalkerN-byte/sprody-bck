import { ApiProperty } from '@nestjs/swagger';

export class SportResponseDto {
  /** Identificador del deporte (generado por la base: no es fijo entre ambientes). */
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Fútbol' })
  nombre!: string;

  /** Cómo se carga el resultado. */
  @ApiProperty({ enum: ['goles', 'puntos', 'sets'], example: 'goles' })
  tipoMarcador!: string;
}
