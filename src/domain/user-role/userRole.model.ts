import { UUID } from "crypto";
import { UserRole } from "./userRole.js";

export interface UserRoleModel {
    usuario_id: string;
    rol_id: string;
    asignado_en: Date;
}

export function toUserRole(model: UserRoleModel): UserRole {
    return new UserRole(
        model.usuario_id as UUID,
        model.rol_id as UUID,
        model.asignado_en,
    );
}

export function toUserRoleModel(userRole: UserRole): UserRoleModel {
    return {
        usuario_id: userRole.userId,
        rol_id: userRole.roleId,
        asignado_en: userRole.assignedAt,
    };
}
