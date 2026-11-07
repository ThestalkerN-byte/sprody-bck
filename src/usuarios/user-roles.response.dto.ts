import { ApiProperty } from '@nestjs/swagger';

/** Usuario con sus roles actualizados. */
export class UserRolesResponseDto {
  /** Identificador del usuario. */
  @ApiProperty({ example: 'b64acdab-6124-4f2f-a983-07cda9ce334b', format: 'uuid' })
  id!: string;

  /** Correo electrónico del usuario. */
  @ApiProperty({ example: 'german@example.com' })
  email!: string;

  /** Roles vigentes del usuario después del cambio. */
  @ApiProperty({ example: ['ADMIN'], isArray: true, type: String })
  roles!: string[];
}
