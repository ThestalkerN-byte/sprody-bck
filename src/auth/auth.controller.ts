import { Throttle } from '@nestjs/throttler';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  AuthCookieWriter,
  REFRESH_COOKIE,
} from '../infrastructure/security/auth-cookie.writer.js';
import { presentAuth, toPublicUser } from './auth.presenter.js';
import { type AuthRequest, requireAuth } from './auth-request.js';
import { ChangePassword } from '../application/auth/change-password.js';
import { ForgotPassword } from '../application/auth/forgot-password.js';
import { LoginUser } from '../application/auth/login-user.js';
import { LogoutUser } from '../application/auth/logout-user.js';
import { RefreshSession } from '../application/auth/refresh-session.js';
import { RegisterUser } from '../application/auth/register-user.js';
import { ResetPassword } from '../application/auth/reset-password.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { ForgotPasswordDto } from './dto/forgot-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { ResetPasswordDto } from './dto/reset-password.dto.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { AuthResponseDto, PublicUserResponseDto } from './dto/public-user.response.dto.js';
import { Public } from './public.decorator.js';

// Límites por IP más estrictos que el default global en rutas de credenciales:
// frenan la fuerza bruta de contraseñas y el abuso del envío de emails de recuperación.
export const LOGINS_POR_MINUTO = 10;
export const REGISTROS_POR_MINUTO = 5;
export const REFRESH_POR_MINUTO = 30;
export const RECUPEROS_POR_MINUTO = 5;
export const CAMBIOS_CLAVE_POR_MINUTO = 5;


@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly registerUser: RegisterUser,
    private readonly loginUser: LoginUser,
    private readonly logoutUser: LogoutUser,
    private readonly refreshSession: RefreshSession,
    private readonly forgotPasswordUseCase: ForgotPassword,
    private readonly resetPasswordUseCase: ResetPassword,
    private readonly changePasswordUseCase: ChangePassword,
    private readonly cookies: AuthCookieWriter,
  ) {}

  @Public()
  @Post('register')
  @Throttle({ default: { limit: REGISTROS_POR_MINUTO, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Registra un jugador e inicia sesión',
    description:
      'Crea la cuenta con rol JUGADOR e inicia sesión de inmediato. Además setea las cookies httpOnly `sprody_access` y `sprody_refresh`. Devuelve el accessToken y el usuario en el cuerpo.',
  })
  @ApiCreatedResponse({ type: AuthResponseDto })
  @ApiErrors(400, 409, 429)
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.registerUser.execute(dto);
    this.cookies.set(response, result);
    return presentAuth(result);
  }

  @Public()
  @Post('login')
  @Throttle({ default: { limit: LOGINS_POR_MINUTO, ttl: 60_000 } })
  @HttpCode(200)
  @ApiOperation({
    summary: 'Inicia sesión',
    description:
      'Valida correo y contraseña. Además setea las cookies httpOnly `sprody_access` y `sprody_refresh`. Devuelve el accessToken y el usuario en el cuerpo. Responde 401 si las credenciales son incorrectas y 403 si la cuenta está inactiva.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiErrors(400, 401, 403, 429)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.loginUser.execute(dto.email, dto.contrasena);
    this.cookies.set(response, result);
    return presentAuth(result);
  }

  @Post('logout')
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cierra la sesión y revoca el refresh',
    description:
      'Revoca el refresh token de la cookie `sprody_refresh` (si existe) y borra las cookies de sesión. Requiere sesión; también se permite si el usuario debe cambiar la contraseña.',
  })
  @ApiOkResponse({ schema: { type: 'object', properties: { message: { type: 'string', example: 'Sesión cerrada' } } } })
  @ApiErrors(401)
  async logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    requireAuth(request);
    await this.logoutUser.execute(request.cookies?.[REFRESH_COOKIE]);
    this.cookies.clear(response);
    return { message: 'Sesión cerrada' };
  }

  @Public()
  @Post('refresh')
  @Throttle({ default: { limit: REFRESH_POR_MINUTO, ttl: 60_000 } })
  @HttpCode(200)
  @ApiOperation({
    summary: 'Rota el refresh y emite un access token nuevo',
    description:
      'Lee el refresh token de la cookie `sprody_refresh` (no recibe cuerpo), lo rota y emite un nuevo access token. Además setea las cookies httpOnly `sprody_access` y `sprody_refresh`. Devuelve el accessToken y el usuario en el cuerpo. Responde 401 si la cookie falta, expiró o fue revocada.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiErrors(401, 429)
  async refresh(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.refreshSession.execute(request.cookies?.[REFRESH_COOKIE]);
    this.cookies.set(response, result);
    return presentAuth(result);
  }

  @Public()
  @Post('forgot-password')
  @Throttle({ default: { limit: RECUPEROS_POR_MINUTO, ttl: 60_000 } })
  @HttpCode(200)
  @ApiOperation({
    summary: 'Pide un token para restablecer la contraseña',
    description:
      'Si el correo pertenece a una cuenta, se genera un token de un solo uso y se notifica. Por seguridad la respuesta es siempre la misma, exista o no la cuenta.',
  })
  @ApiOkResponse({ schema: { type: 'object', properties: { message: { type: 'string', example: 'Si el correo está registrado, vas a recibir instrucciones para restablecer la contraseña.' } } } })
  @ApiErrors(400, 429)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.forgotPasswordUseCase.execute(dto.email);
  }

  @Public()
  @Post('reset-password')
  @Throttle({ default: { limit: RECUPEROS_POR_MINUTO, ttl: 60_000 } })
  @HttpCode(200)
  @ApiOperation({
    summary: 'Restablece la contraseña con el token de un solo uso',
    description:
      'Cambia la contraseña usando el token recibido por forgot-password. Responde 400 si los datos no cumplen la política o no coinciden, o si el enlace es inválido, expiró o ya fue usado.',
  })
  @ApiOkResponse({ schema: { type: 'object', properties: { message: { type: 'string', example: 'Contraseña actualizada' } } } })
  @ApiErrors(400, 429)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.resetPasswordUseCase.execute(
      dto.token,
      dto.contrasena,
      dto.confirmarContrasena,
    );
  }

  @Post('change-password')
  @Throttle({ default: { limit: CAMBIOS_CLAVE_POR_MINUTO, ttl: 60_000 } })
  @HttpCode(200)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Cambia la contraseña de la sesión actual',
    description:
      'Requiere la contraseña actual y una nueva distinta que cumpla la política. Abre una sesión nueva: setea las cookies httpOnly `sprody_access` y `sprody_refresh` y devuelve el accessToken y el usuario en el cuerpo. Es una de las rutas permitidas cuando el usuario debe cambiar la contraseña. Responde 400 si la actual es incorrecta o la nueva es inválida.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiErrors(400, 401, 429)
  async changePassword(
    @Body() dto: ChangePasswordDto,
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const auth = requireAuth(request);
    const result = await this.changePasswordUseCase.execute(
      auth.user.id,
      dto.contrasenaActual,
      dto.contrasenaNueva,
    );
    this.cookies.set(response, result);
    return presentAuth(result);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Devuelve el usuario de la sesión',
    description:
      'Devuelve el usuario autenticado con sus roles. Es una de las rutas permitidas cuando el usuario debe cambiar la contraseña.',
  })
  @ApiOkResponse({ type: PublicUserResponseDto })
  @ApiErrors(401)
  me(@Req() request: AuthRequest) {
    const auth = requireAuth(request);
    return toPublicUser(auth.user, auth.roles);
  }
}
