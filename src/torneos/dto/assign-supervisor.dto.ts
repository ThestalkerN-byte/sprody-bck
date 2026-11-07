import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class AssignSupervisorDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID(undefined, { message: 'usuarioId debe ser un UUID válido' })
  usuarioId!: string;
}
