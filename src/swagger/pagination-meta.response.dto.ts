import { ApiProperty } from '@nestjs/swagger';

/** Metadatos de una respuesta paginada. */
export class PaginationMetaResponseDto {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 12 })
  limit!: number;

  @ApiProperty({ example: 37 })
  total!: number;

  @ApiProperty({ example: 4 })
  totalPages!: number;
}
