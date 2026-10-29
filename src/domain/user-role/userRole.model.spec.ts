import { UUID } from "crypto";
import { toUserRole, toUserRoleModel, type UserRoleModel } from "./userRole.model.js";

const userId = "11111111-1111-4111-8111-111111111111" as UUID;
const roleId = "22222222-2222-4222-8222-222222222222" as UUID;
const assignedAt = new Date("2026-10-23T12:00:00.000Z");

const row: UserRoleModel = {
    usuario_id: userId,
    rol_id: roleId,
    asignado_en: assignedAt,
};

describe("UserRoleModel", () => {
    it("mapea la fila de usuario_roles a la entidad y de vuelta", () => {
        expect(toUserRoleModel(toUserRole(row))).toEqual(row);
    });
});
