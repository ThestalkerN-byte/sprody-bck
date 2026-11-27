import { ApiProperty } from '@nestjs/swagger';
import {
  CRITERIOS_DESEMPATE,
  FORMATOS,
  VISIBILIDADES,
} from './create-tournament.dto.js';

/** Torneo tal como lo devuelve la API (no incluye el token de invitación). */
export class TournamentResponseDto {
  /** Identificador del torneo. */
  @ApiProperty({
    format: 'uuid',
    example: '3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b',
  })
  id!: string;

  /** Usuario organizador (quien creó el torneo). */
  @ApiProperty({
    format: 'uuid',
    example: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  })
  organizadorId!: string;

  /** Deporte del torneo. */
  @ApiProperty({
    format: 'uuid',
    example: '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e',
  })
  deporteId!: string;

  /**
   * Plantilla de puntuación del torneo, o null si no tiene. En la grilla (GET /torneos) también es
   * null si la plantilla es personalizada y quien mira no es el organizador ni un SADMIN.
   */
  @ApiProperty({ format: 'uuid', nullable: true, type: String, example: null })
  plantillaId!: string | null;

  /** Nombre del torneo. */
  @ApiProperty({ example: 'Copa Sprody 2026' })
  nombre!: string;

  /** Cantidad de rondas (fechas) del torneo. */
  @ApiProperty({ example: 5 })
  cantidadRondas!: number;

  /** Formato de competencia. */
  @ApiProperty({ enum: FORMATOS, example: 'liga' })
  formato!: string;

  /** Visibilidad: público (ingreso directo) o privado (con solicitud). */
  @ApiProperty({ enum: VISIBILIDADES, example: 'privado' })
  visibilidad!: string;

  /** Descripción del torneo, si se informó. */
  @ApiProperty({
    nullable: true,
    type: String,
    example: 'Torneo de verano entre amigos',
  })
  descripcion!: string | null;

  /** Ciudad sede, si se informó. */
  @ApiProperty({ nullable: true, type: String, example: 'Córdoba' })
  ciudad!: string | null;

  /** Complejo o predio sede, si se informó. */
  @ApiProperty({ nullable: true, type: String, example: 'Complejo Los Pinos' })
  complejo!: string | null;

  /** Fecha límite para cargar pronósticos (ISO 8601), o null si no hay. */
  @ApiProperty({
    format: 'date-time',
    nullable: true,
    type: String,
    example: '2026-03-01T12:00:00.000Z',
  })
  fechaLimitePronosticos!: string | null;

  /** Criterio de desempate de la tabla. */
  @ApiProperty({ enum: CRITERIOS_DESEMPATE, example: 'puntos_aciertos_fecha' })
  criterioDesempate!: string;

  /** Cantidad de puestos que reciben premio. */
  @ApiProperty({ example: 3 })
  puestosConPremio!: number;

  /** Estado: 'activo' o 'finalizado'. Un torneo finalizado no admite más cambios (es definitivo). */
  @ApiProperty({ enum: ['activo', 'finalizado'], example: 'activo' })
  estado!: string;

  /** Costo de inscripción en pesos enteros; null = gratis (siempre null en un torneo público). */
  @ApiProperty({ type: Number, nullable: true, example: 5000 })
  costoInscripcion!: number | null;

  /** Alias BCRA o CBU/CVU para transferir la inscripción; null si es gratis. */
  @ApiProperty({ type: String, nullable: true, example: 'torneo.sprody.mp' })
  aliasTransferencia!: string | null;
}
