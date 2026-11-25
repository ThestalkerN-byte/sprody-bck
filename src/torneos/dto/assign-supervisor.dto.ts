import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class AssignSupervisorDto {
  /** Usuario a asignar como supervisor del torneo (no puede ser el organizador ni supervisar otro torneo). */
  @ApiProperty({
    format: 'uuid',
    example: '5c4d3e2f-1a0b-4c9d-8e7f-6a5b4c3d2e1f',
  })
  @IsUUID(undefined, { message: 'usuarioId debe ser un UUID válido' })
  usuarioId!: string;
}
