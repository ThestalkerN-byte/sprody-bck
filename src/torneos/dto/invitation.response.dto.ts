import { ApiProperty } from '@nestjs/swagger';

/** Link de invitación generado para un torneo privado. */
export class InvitationCreatedResponseDto {
  /** Token opaco de la invitación. */
  @ApiProperty({ example: 'q1w2e3r4t5y6u7i8o9p0' })
  token!: string;

  /** Ruta relativa de la API para resolver el link. */
  @ApiProperty({ example: '/torneos/invitacion/q1w2e3r4t5y6u7i8o9p0' })
  ruta!: string;
}

/** Destino al que lleva un link de invitación. */
export class InvitationTargetResponseDto {
  /** Torneo al que apunta la invitación. */
  @ApiProperty({
    format: 'uuid',
    example: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
  })
  torneoId!: string;

  /** Nombre del torneo. */
  @ApiProperty({ example: 'Copa Sprody 2026' })
  nombre!: string;

  /** Ruta a la que debe redirigir el cliente. */
  @ApiProperty({ example: '/torneos/3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b' })
  redirigirA!: string;
}
