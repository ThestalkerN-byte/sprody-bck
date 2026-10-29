export abstract class PasswordHasher {
    abstract hash(plain: string): Promise<string>;
    abstract verify(passwordHash: string, plain: string): Promise<boolean>;
    abstract dummyHash(): Promise<string>;
}
