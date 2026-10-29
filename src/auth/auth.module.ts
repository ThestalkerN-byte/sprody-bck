import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Clock, SystemClock } from '../domain/auth/clock.js';
import { PasswordHasher } from '../domain/auth/password-hasher.js';
import { PasswordResetNotifier } from '../domain/auth/password-reset.notifier.js';
import { PasswordResetRepository } from '../domain/auth/password-reset.repository.js';
import { SessionRepository } from '../domain/auth/session.repository.js';
import { UserRepository } from '../domain/auth/user.repository.js';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { LogPasswordResetNotifier } from '../infrastructure/notifications/log-password-reset.notifier.js';
import { PgPasswordResetRepository } from '../infrastructure/persistence/pg-password-reset.repository.js';
import { PgSessionRepository } from '../infrastructure/persistence/pg-session.repository.js';
import { PgUserRepository } from '../infrastructure/persistence/pg-user.repository.js';
import { Argon2PasswordHasher } from '../infrastructure/security/argon2-password-hasher.js';
import { AUTH_CONFIG, loadAuthConfig } from '../infrastructure/security/auth.config.js';
import { AuthCookieWriter } from '../infrastructure/security/auth-cookie.writer.js';
import { TokenService } from '../infrastructure/security/token.service.js';
import { GeoModule } from '../geo/geo.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { MustChangePasswordGuard } from './must-change-password.guard.js';

@Module({
  imports: [DatabaseModule, GeoModule],
  controllers: [AuthController],
  providers: [
    { provide: AUTH_CONFIG, useFactory: loadAuthConfig },
    AuthService,
    TokenService,
    AuthCookieWriter,
    { provide: PasswordHasher, useClass: Argon2PasswordHasher },
    { provide: UserRepository, useClass: PgUserRepository },
    { provide: SessionRepository, useClass: PgSessionRepository },
    { provide: PasswordResetRepository, useClass: PgPasswordResetRepository },
    { provide: PasswordResetNotifier, useClass: LogPasswordResetNotifier },
    { provide: Clock, useFactory: () => new SystemClock() },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MustChangePasswordGuard },
  ],
})
export class AuthModule {}
