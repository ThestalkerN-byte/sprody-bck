import { ApiProperty } from '@nestjs/swagger';
import { SportResponseDto } from './sport.response.dto.js';

export class SportAdminResponseDto extends SportResponseDto {
  /** false = dado de baja (no aparece en GET /deportes). */
  @ApiProperty({ example: true })
  activo!: boolean;
}
