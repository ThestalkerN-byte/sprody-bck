export abstract class AuthSettings {
    abstract readonly resetTtlMs: number;
    abstract readonly refreshTtlMs: number;
}
