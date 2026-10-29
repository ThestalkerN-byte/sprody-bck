import { UUID } from "crypto";
import { User } from "./user.js";

export interface UserModel {
    id: string;
    email: string;
    password_hash: string;
    nombre: string;
    apellido: string | null;
    fecha_nacimiento: Date | null;
    pais_id: number | null;
    provincia_id: number | null;
    ciudad_id: number | null;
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
        model.apellido,
        model.fecha_nacimiento,
        model.pais_id,
        model.provincia_id,
        model.ciudad_id,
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
        apellido: user.lastName,
        fecha_nacimiento: user.birthDate,
        pais_id: user.countryId,
        provincia_id: user.provinceId,
        ciudad_id: user.cityId,
        activo: user.active,
        debe_cambiar_password: user.mustChangePassword,
        password_actualizado_en: user.passwordUpdatedAt,
        created_at: timestamps.createdAt,
        updated_at: timestamps.updatedAt,
    };
}
