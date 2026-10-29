import { UUID } from "crypto";

export interface IUser {
    readonly id: UUID;
    readonly name: string;
    readonly email: string;
    readonly passwordHash: string;
    readonly active: boolean;
    readonly mustChangePassword: boolean;
    readonly passwordUpdatedAt: Date | null;
    readonly lastName: string | null;
    readonly birthDate: Date | null;
    readonly countryId: number | null;
    readonly provinceId: number | null;
    readonly cityId: number | null;
}
