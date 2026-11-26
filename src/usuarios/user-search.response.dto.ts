import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class UserSearchItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Juan' })
  nombre!: string;

  @ApiProperty({ example: 'Pérez', nullable: true, type: String })
  apellido!: string | null;

  @ApiProperty({
    example: 'juan@x.com',
    nullable: true,
    type: String,
    description: 'SADMIN: siempre. ADMIN: solo si buscó el email completo; si no, null.',
  })
  email!: string | null;

  @ApiPropertyOptional({ type: [String], example: ['JUGADOR'], description: 'Solo SADMIN.' })
  roles?: string[];

  @ApiPropertyOptional({ description: 'Solo SADMIN.' })
  activo?: boolean;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Solo SADMIN. Torneo que supervisa el usuario, o null.',
  })
  supervisaTorneoId?: string | null;
}

export class UserSearchResponseDto {
  @ApiProperty({ type: [UserSearchItemResponseDto] })
  items!: UserSearchItemResponseDto[];

  @ApiProperty({ example: 10, description: 'Límite aplicado (ADMIN: máximo 10).' })
  limit!: number;

  @ApiProperty({ description: 'Hay más coincidencias: afiná la búsqueda. No se expone un total.' })
  hayMas!: boolean;
}
