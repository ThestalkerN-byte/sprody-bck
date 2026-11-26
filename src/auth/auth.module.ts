import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Clock, SystemClock } from '../domain/auth/clock.js';
import { AuthSettings } from '../domain/auth/auth-settings.js';
import { TokenIssuer } from '../domain/auth/token-issuer.js';
import { PasswordHasher } from '../domain/auth/password-hasher.js';
import { PasswordResetNotifier } from '../domain/auth/password-reset.notifier.js';
import { PasswordResetRepository } from '../domain/auth/password-reset.repository.js';
import { RoleRepository } from '../domain/auth/role.repository.js';
import { PgRoleRepository } from '../infrastructure/persistence/pg-role.repository.js';
import { SessionRepository } from '../domain/auth/session.repository.js';
import { UserRepository } from '../domain/auth/user.repository.js';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { ThrottlerModule } from '@nestjs/throttler';
import {
  PEDIDOS_POR_MINUTO_DEFAULT,
  throttlers,
  UserThrottlerGuard,
} from '../infrastructure/http/user-throttler.guard.js';
import { LogPasswordResetNotifier } from '../infrastructure/notifications/log-password-reset.notifier.js';
import { PgPasswordResetRepository } from '../infrastructure/persistence/pg-password-reset.repository.js';
import { PgSessionRepository } from '../infrastructure/persistence/pg-session.repository.js';
import { PgUserRepository } from '../infrastructure/persistence/pg-user.repository.js';
import { Argon2PasswordHasher } from '../infrastructure/security/argon2-password-hasher.js';
import { AUTH_CONFIG, loadAuthConfig, toAuthSettings, type AuthConfig } from '../infrastructure/security/auth.config.js';
import { AuthCookieWriter } from '../infrastructure/security/auth-cookie.writer.js';
import { TokenService } from '../infrastructure/security/token.service.js';
import { ChangePassword } from '../application/auth/change-password.js';
import { ForgotPassword } from '../application/auth/forgot-password.js';
import { LoginUser } from '../application/auth/login-user.js';
import { LogoutUser } from '../application/auth/logout-user.js';
import { RefreshSession } from '../application/auth/refresh-session.js';
import { RegisterUser } from '../application/auth/register-user.js';
import { ResetPassword } from '../application/auth/reset-password.js';
import { SessionOpener } from '../application/auth/session-opener.js';
import { GeoRepository } from '../domain/auth/geo.repository.js';
import { GeoModule } from '../geo/geo.module.js';
import { AuthController } from './auth.controller.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { MustChangePasswordGuard } from './must-change-password.guard.js';
import { RolesGuard } from './roles.guard.js';

@Module({
  imports: [
    DatabaseModule,
    GeoModule,
    // Global: el storage y las opciones quedan disponibles para UserThrottlerGuard y @Throttle.
    ThrottlerModule.forRoot(throttlers(PEDIDOS_POR_MINUTO_DEFAULT)),
  ],
  controllers: [AuthController],
  providers: [
    { provide: AUTH_CONFIG, useFactory: loadAuthConfig },
    {
      provide: SessionOpener,
      useFactory: (s: SessionRepository, t: TokenIssuer, c: Clock, a: AuthSettings) =>
        new SessionOpener(s, t, c, a),
      inject: [SessionRepository, TokenIssuer, Clock, AuthSettings],
    },
    {
      provide: RegisterUser,
      useFactory: (u: UserRepository, r: RoleRepository, g: GeoRepository, h: PasswordHasher, c: Clock, o: SessionOpener) =>
        new RegisterUser(u, r, g, h, c, o),
      inject: [UserRepository, RoleRepository, GeoRepository, PasswordHasher, Clock, SessionOpener],
    },
    {
      provide: LoginUser,
      useFactory: (u: UserRepository, r: RoleRepository, h: PasswordHasher, o: SessionOpener) => new LoginUser(u, r, h, o),
      inject: [UserRepository, RoleRepository, PasswordHasher, SessionOpener],
    },
    {
      provide: LogoutUser,
      useFactory: (s: SessionRepository, t: TokenIssuer, c: Clock) => new LogoutUser(s, t, c),
      inject: [SessionRepository, TokenIssuer, Clock],
    },
    {
      provide: RefreshSession,
      useFactory: (u: UserRepository, r: RoleRepository, s: SessionRepository, t: TokenIssuer, c: Clock, o: SessionOpener) =>
        new RefreshSession(u, r, s, t, c, o),
      inject: [UserRepository, RoleRepository, SessionRepository, TokenIssuer, Clock, SessionOpener],
    },
    {
      provide: ForgotPassword,
      useFactory: (
        u: UserRepository, r: PasswordResetRepository, t: TokenIssuer,
        n: PasswordResetNotifier, c: Clock, a: AuthSettings,
      ) => new ForgotPassword(u, r, t, n, c, a),
      inject: [UserRepository, PasswordResetRepository, TokenIssuer, PasswordResetNotifier, Clock, AuthSettings],
    },
    {
      provide: ResetPassword,
      useFactory: (
        u: UserRepository, s: SessionRepository, r: PasswordResetRepository,
        h: PasswordHasher, t: TokenIssuer, c: Clock,
      ) => new ResetPassword(u, s, r, h, t, c),
      inject: [UserRepository, SessionRepository, PasswordResetRepository, PasswordHasher, TokenIssuer, Clock],
    },
    {
      provide: ChangePassword,
      useFactory: (u: UserRepository, r: RoleRepository, s: SessionRepository, h: PasswordHasher, c: Clock, o: SessionOpener) =>
        new ChangePassword(u, r, s, h, c, o),
      inject: [UserRepository, RoleRepository, SessionRepository, PasswordHasher, Clock, SessionOpener],
    },
    TokenService,
    { provide: TokenIssuer, useExisting: TokenService },
    {
      provide: AuthSettings,
      useFactory: (config: AuthConfig) => toAuthSettings(config),
      inject: [AUTH_CONFIG],
    },
    AuthCookieWriter,
    { provide: PasswordHasher, useClass: Argon2PasswordHasher },
    { provide: UserRepository, useClass: PgUserRepository },
    { provide: RoleRepository, useClass: PgRoleRepository },
    { provide: SessionRepository, useClass: PgSessionRepository },
    { provide: PasswordResetRepository, useClass: PgPasswordResetRepository },
    { provide: PasswordResetNotifier, useClass: LogPasswordResetNotifier },
    { provide: Clock, useFactory: () => new SystemClock() },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MustChangePasswordGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Después de los guards de auth: así `request.auth` existe y el límite cuenta por usuario.
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
  ],
  exports: [TokenIssuer],
})
export class AuthModule {}
