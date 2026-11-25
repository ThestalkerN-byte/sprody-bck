import { ApiProperty } from '@nestjs/swagger';

/** Usuario tal como lo devuelve la API (ver auth.presenter.ts). */
export class PublicUserResponseDto {
  @ApiProperty({
    example: 'b64acdab-6124-4f2f-a983-07cda9ce334b',
    format: 'uuid',
  })
  id!: string;

  @ApiProperty({ example: 'German' })
  nombre!: string;

  @ApiProperty({ example: 'Campodonico', nullable: true, type: String })
  apellido!: string | null;

  @ApiProperty({ example: 'german@example.com' })
  email!: string;

  @ApiProperty({
    example: '1995-05-05',
    nullable: true,
    type: String,
    description: 'Formato YYYY-MM-DD',
  })
  fechaNacimiento!: string | null;

  @ApiProperty({ example: 11, nullable: true, type: Number })
  paisId!: number | null;

  @ApiProperty({ example: 3656, nullable: true, type: Number })
  provinciaId!: number | null;

  @ApiProperty({ example: 154321, nullable: true, type: Number })
  ciudadId!: number | null;

  @ApiProperty({ example: ['JUGADOR'], isArray: true, type: String })
  roles!: string[];

  @ApiProperty({
    example: false,
    description:
      'Si es true, solo puede usar /auth/me, /auth/change-password y /auth/logout hasta cambiar la contraseña',
  })
  mustChangePassword!: boolean;
}

/** Respuesta de login, registro, refresh y cambio de contraseña. */
export class AuthResponseDto {
  @ApiProperty({
    description:
      'JWT de acceso: pegalo en Authorize (Bearer) para probar rutas protegidas',
  })
  accessToken!: string;

  @ApiProperty({ type: PublicUserResponseDto })
  user!: PublicUserResponseDto;
}
