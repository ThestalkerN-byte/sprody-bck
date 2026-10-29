import { UUID } from "crypto";
import { User } from "./user.js";

export interface UserModel {
    id: string;
    email: string;
    password_hash: string;
    nombre: string;
    activo: boolean;
    debe_cambiar_password: boolean;
    password_actualizado_en: Date | null;
    created_at: Date;
    updated_at: Date;
}

export function toUser(model: UserModel): User {
    return new User(
        model.id as UUID,
        model.nombre,
        model.email,
        model.password_hash,
        model.activo,
        model.debe_cambiar_password,
        model.password_actualizado_en,
    );
}

export function toUserModel(
    user: User,
    timestamps: { createdAt: Date; updatedAt: Date },
): UserModel {
    return {
        id: user.id,
        email: user.email,
        password_hash: user.passwordHash,
        nombre: user.name,
        activo: user.active,
        debe_cambiar_password: user.mustChangePassword,
        password_actualizado_en: user.passwordUpdatedAt,
        created_at: timestamps.createdAt,
        updated_at: timestamps.updatedAt,
    };
}
