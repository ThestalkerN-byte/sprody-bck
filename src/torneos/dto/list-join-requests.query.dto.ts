import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { type JoinRequestStatus } from '../../domain/tournament-join-request/iTournamentJoinRequest.js';
import { MAX_PAGE, blankToUndefined } from '../../infrastructure/http/query-helpers.js';

export const MAX_JOIN_REQUESTS_LIMIT = 50;
export const JOIN_REQUEST_STATUSES: readonly JoinRequestStatus[] = [
  'pendiente',
  'aceptada',
  'rechazada',
];

export class ListJoinRequestsQueryDto {
  /** Página (1-based). */
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: 'Debe ser mayor o igual a 1' })
  @Max(MAX_PAGE, { message: `Debe ser menor o igual a ${MAX_PAGE}` })
  page: number = 1;

  /** Filas por página. */
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_JOIN_REQUESTS_LIMIT, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Debe ser un entero' })
  @Min(1, { message: `Debe ser entre 1 y ${MAX_JOIN_REQUESTS_LIMIT}` })
  @Max(MAX_JOIN_REQUESTS_LIMIT, { message: `Debe ser entre 1 y ${MAX_JOIN_REQUESTS_LIMIT}` })
  limit: number = 10;

  /**
   * Estado de las solicitudes. No hay filtro por defecto: sin `estado` devuelve todas
   * (pendientes, aceptadas y rechazadas). Para la bandeja de pendientes, enviar `estado=pendiente`.
   */
  @ApiPropertyOptional({
    enum: JOIN_REQUEST_STATUSES,
    description:
      'Filtra por estado. Sin valor devuelve todas las solicitudes, de cualquier estado.',
  })
  @Transform(blankToUndefined)
  @IsOptional()
  @IsIn(JOIN_REQUEST_STATUSES, { message: 'Debe ser pendiente, aceptada o rechazada' })
  estado?: JoinRequestStatus;

  /** Parte del nombre, apellido o email del solicitante (3 a 100 caracteres; vacío se ignora). */
  @ApiPropertyOptional({ minLength: 3, maxLength: 100, example: 'juan@' })
  @Transform(blankToUndefined)
  @IsOptional()
  @IsString({ message: 'Debe ser un texto' })
  @MinLength(3, { message: 'Debe tener al menos 3 caracteres' })
  @MaxLength(100, { message: 'Supera el máximo de 100 caracteres' })
  busqueda?: string;
}
