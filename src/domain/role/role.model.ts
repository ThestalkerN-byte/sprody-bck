import { UUID } from "crypto";
import { Role } from "./role.js";

export interface RoleModel {
    id: string;
    nombre: Role["name"];
}

export function toRole(model: RoleModel): Role {
    return new Role(model.id as UUID, model.nombre);
}

export function toRoleModel(role: Role): RoleModel {
    return {
        id: role.id,
        nombre: role.name,
    };
}
