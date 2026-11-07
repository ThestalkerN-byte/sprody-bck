import { UUID } from "crypto";
import { User } from "../abstract/users/user.js";

export interface UserProfilePatch {
    name?: string;
    lastName?: string;
    birthDate?: Date;
    countryId?: number;
    provinceId?: number;
    cityId?: number;
}

export abstract class UserRepository {
    abstract findByEmail(email: string): Promise<User | null>;
    abstract findById(id: UUID): Promise<User | null>;
    abstract insert(user: User, roleId: UUID): Promise<User>;
    abstract updatePassword(
        id: UUID,
        passwordHash: string,
        mustChangePassword: boolean,
        passwordUpdatedAt: Date,
    ): Promise<void>;
    abstract updateProfile(id: UUID, patch: UserProfilePatch): Promise<User | null>;
}
