import { Injectable, Logger } from '@nestjs/common';
import { PasswordResetNotifier } from '../../domain/auth/password-reset.notifier.js';

@Injectable()
export class LogPasswordResetNotifier extends PasswordResetNotifier {
  private readonly logger = new Logger(LogPasswordResetNotifier.name);

  notify(email: string, token: string, expiresAt: Date): Promise<void> {
    this.logger.log(
      `Recuperación de contraseña para ${email}. Token: ${token}. Expira: ${expiresAt.toISOString()}`,
    );
    return Promise.resolve();
  }
}
