import { ApiProperty, getSchemaPath, ApiExtraModels } from '@nestjs/swagger';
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

/**
 * Torneo privado visto por alguien que no es miembro: solo lo necesario para pedir ingreso.
 * No incluye organizador, descripción, ciudad, complejo ni plantilla. Costo y alias de
 * inscripción solo vienen si quien mira tiene sesión.
 */
export class RestrictedTournamentCardResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Prode de la oficina' })
  nombre!: string;

  @ApiProperty({ format: 'uuid' })
  deporteId!: string;

  @ApiProperty({ example: 'Fútbol' })
  deporteNombre!: string;

  @ApiProperty({ example: 'privado' })
  visibilidad!: string;

  @ApiProperty({ example: 8 })
  cantidadParticipantes!: number;

  /** Solo con sesión: costo de inscripción en pesos; null = gratis. Sin sesión la clave no viene. */
  @ApiProperty({ type: Number, nullable: true, required: false, example: 5000 })
  costoInscripcion?: number | null;

  /** Solo con sesión: alias o CBU/CVU para transferir; null si es gratis. Sin sesión no viene. */
  @ApiProperty({ type: String, nullable: true, required: false, example: 'torneo.sprody.mp' })
  aliasTransferencia?: string | null;
}

@ApiExtraModels(TournamentCardResponseDto, RestrictedTournamentCardResponseDto)
export class TournamentPageResponseDto {
  /** Tarjeta completa, o reducida si es un privado del que el usuario no es miembro (salvo `todos=true`). */
  @ApiProperty({
    type: 'array',
    items: {
      oneOf: [
        { $ref: getSchemaPath(TournamentCardResponseDto) },
        { $ref: getSchemaPath(RestrictedTournamentCardResponseDto) },
      ],
    },
  })
  data!: (TournamentCardResponseDto | RestrictedTournamentCardResponseDto)[];

  @ApiProperty({ type: TournamentPageMetaResponseDto })
  meta!: TournamentPageMetaResponseDto;
}
