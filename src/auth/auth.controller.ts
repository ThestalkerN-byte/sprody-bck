import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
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
import { Public } from './public.decorator.js';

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
  @ApiOperation({ summary: 'Registra un jugador e inicia sesión' })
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
  @HttpCode(200)
  @ApiOperation({ summary: 'Inicia sesión' })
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
  @ApiOperation({ summary: 'Cierra la sesión y revoca el refresh' })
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
  @HttpCode(200)
  @ApiOperation({ summary: 'Rota el refresh y emite un access token nuevo' })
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
  @HttpCode(200)
  @ApiOperation({ summary: 'Pide un token para restablecer la contraseña' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.forgotPasswordUseCase.execute(dto.email);
  }

  @Public()
  @Post('reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restablece la contraseña con el token de un solo uso' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.resetPasswordUseCase.execute(
      dto.token,
      dto.contrasena,
      dto.confirmarContrasena,
    );
  }

  @Post('change-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Cambia la contraseña de la sesión actual' })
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
  @ApiOperation({ summary: 'Devuelve el usuario de la sesión' })
  me(@Req() request: AuthRequest) {
    const auth = requireAuth(request);
    return toPublicUser(auth.user, auth.roles);
  }
}
