export abstract class PasswordResetNotifier {
    abstract notify(email: string, token: string, expiresAt: Date): Promise<void>;
}
