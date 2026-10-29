import { UUID } from "crypto";
import { IUser } from "./iUser.js";

export class User implements IUser {
    constructor(
        public readonly id: UUID,
        public readonly name: string,
        public readonly email: string,
        public readonly passwordHash: string,
        public readonly active: boolean,
        public readonly mustChangePassword: boolean,
        public readonly passwordUpdatedAt: Date | null,
        public readonly lastName: string | null,
        public readonly birthDate: Date | null,
        public readonly countryId: number | null,
        public readonly provinceId: number | null,
        public readonly cityId: number | null,
    ) {}
}
