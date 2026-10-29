import { UUID } from "crypto";
import { User } from "../abstract/users/user.js";

export abstract class UserRepository {
    abstract findByEmail(email: string): Promise<User | null>;
    abstract findById(id: UUID): Promise<User | null>;
    abstract findRoleNames(userId: UUID): Promise<string[]>;
    abstract insert(user: User, roleId: UUID): Promise<User>;
    abstract updatePassword(
        id: UUID,
        passwordHash: string,
        mustChangePassword: boolean,
        passwordUpdatedAt: Date,
    ): Promise<void>;
}
