import { UUID } from "crypto";
import { toRole, toRoleModel, type RoleModel } from "./role.model.js";

const id = "33333333-3333-4333-8333-333333333333" as UUID;

const row: RoleModel = {
    id,
    nombre: "organizador",
};

describe("RoleModel", () => {
    it("mapea la fila de roles a la entidad y de vuelta", () => {
        expect(toRoleModel(toRole(row))).toEqual(row);
    });
});
