import { ApiProperty } from '@nestjs/swagger';

/** Supervisor asignado a un torneo. */
export class SupervisorResponseDto {
  /** Identificador del usuario supervisor. */
  @ApiProperty({
    format: 'uuid',
    example: '5c4d3e2f-1a0b-4c9d-8e7f-6a5b4c3d2e1f',
  })
  usuarioId!: string;

  /** Email del supervisor. */
  @ApiProperty({ format: 'email', example: 'ana.perez@example.com' })
  email!: string;

  /** Nombre del supervisor. */
  @ApiProperty({ example: 'Ana' })
  nombre!: string;

  /** Apellido del supervisor, si lo cargó. */
  @ApiProperty({ nullable: true, type: String, example: 'Pérez' })
  apellido!: string | null;

  /** Momento de la asignación (ISO 8601). */
  @ApiProperty({ format: 'date-time', example: '2026-02-10T15:30:00.000Z' })
  asignadoEn!: string;
}

/** Supervisor recién asignado, con el torneo al que fue asignado. */
export class AssignedSupervisorResponseDto extends SupervisorResponseDto {
  /** Torneo al que se lo asignó. */
  @ApiProperty({
    format: 'uuid',
    example: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
  })
  torneoId!: string;
}
