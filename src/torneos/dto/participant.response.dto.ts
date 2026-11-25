import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaResponseDto } from '../../swagger/pagination-meta.response.dto.js';

export class AdminParticipantUserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Ana' })
  nombre!: string;

  @ApiProperty({ nullable: true, type: String, example: 'Pérez' })
  apellido!: string | null;

  /** Visible solo para quien gestiona el torneo (este endpoint es exclusivo de gestores). */
  @ApiProperty({ format: 'email', example: 'ana@example.com' })
  email!: string;
}

/** Participante confirmado visto desde el backoffice. */
export class AdminParticipantResponseDto {
  @ApiProperty({ type: AdminParticipantUserResponseDto })
  usuario!: AdminParticipantUserResponseDto;

  /** Fecha de ingreso al torneo (ISO 8601). */
  @ApiProperty({ format: 'date-time' })
  fechaAlta!: string;

  /** Puntos acumulados en la tabla de posiciones (0 si todavía no tiene). */
  @ApiProperty({ example: 12 })
  puntos!: number;

  /** Puesto actual, o null si todavía no tiene. */
  @ApiProperty({ nullable: true, type: Number, example: 3 })
  puesto!: number | null;

  /** Es el organizador del torneo. */
  @ApiProperty({ example: false })
  esOrganizador!: boolean;

  /** Es supervisor de este torneo. */
  @ApiProperty({ example: false })
  esSupervisor!: boolean;
}

export class AdminParticipantPageResponseDto {
  @ApiProperty({ type: [AdminParticipantResponseDto] })
  data!: AdminParticipantResponseDto[];

  @ApiProperty({ type: PaginationMetaResponseDto })
  meta!: PaginationMetaResponseDto;
}
