import { ApiProperty } from '@nestjs/swagger';

/** Solicitud de ingreso a un torneo privado. */
export class JoinRequestResponseDto {
  /** Identificador de la solicitud. */
  @ApiProperty({
    format: 'uuid',
    example: '7d6e5f4a-3b2c-4d1e-8f9a-0b1c2d3e4f5a',
  })
  id!: string;

  /** Torneo al que se pidió ingresar. */
  @ApiProperty({
    format: 'uuid',
    example: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
  })
  torneoId!: string;

  /** Usuario que pidió ingresar. */
  @ApiProperty({
    format: 'uuid',
    example: '5c4d3e2f-1a0b-4c9d-8e7f-6a5b4c3d2e1f',
  })
  usuarioId!: string;

  /** Estado de la solicitud. */
  @ApiProperty({
    enum: ['pendiente', 'aceptada', 'rechazada'],
    example: 'pendiente',
  })
  estado!: string;

  /** Momento en que se creó la solicitud (ISO 8601). */
  @ApiProperty({ format: 'date-time', example: '2026-02-10T15:30:00.000Z' })
  solicitadaEn!: string;

  /** Momento en que se resolvió (ISO 8601); null mientras esté pendiente. */
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    example: null,
  })
  resueltaEn!: string | null;

  /** Usuario que la resolvió; null mientras esté pendiente. */
  @ApiProperty({ format: 'uuid', nullable: true, type: String, example: null })
  resueltaPor!: string | null;
}

/** Respuesta de unirse a un torneo público (201). */
export class JoinedResponseDto {
  /** Siempre `ingresado`: el usuario ya es participante. */
  @ApiProperty({ enum: ['ingresado'], example: 'ingresado' })
  resultado!: string;
}

/** Respuesta de unirse a un torneo privado (202). */
export class JoinRequestPendingResponseDto {
  /** Siempre `solicitud_pendiente`: falta que la resuelva el organizador o un supervisor. */
  @ApiProperty({
    enum: ['solicitud_pendiente'],
    example: 'solicitud_pendiente',
  })
  resultado!: string;

  /** Solicitud creada. */
  @ApiProperty({ type: () => JoinRequestResponseDto })
  solicitud!: JoinRequestResponseDto;
}
