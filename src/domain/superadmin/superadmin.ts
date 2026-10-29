import { UUID } from "crypto";
import { User } from "../abstract/users/user.js";


export class SuperAdmin extends User {
    constructor(
        id: UUID,
        name: string,
        email: string,
        passwordHash: string,
        active: boolean,
        mustChangePassword: boolean,
        passwordUpdatedAt: Date | null,
    ) {
        super(
            id,
            name,
            email,
            passwordHash,
            active,
            mustChangePassword,
            passwordUpdatedAt,
        );
    }
}