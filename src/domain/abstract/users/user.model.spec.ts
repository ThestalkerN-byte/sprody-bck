import { UUID } from "crypto";
import { toUser, toUserModel, type UserModel } from "./user.model.js";

const id = "11111111-1111-4111-8111-111111111111" as UUID;
const countryId = 11;
const provinceId = 24;
const cityId = 100;
const createdAt = new Date("2026-10-23T12:00:00.000Z");
const updatedAt = new Date("2026-10-23T15:00:00.000Z");
const birthDate = new Date("2000-05-02T00:00:00.000Z");

const row: UserModel = {
    id,
    email: "org@sprody.test",
    password_hash: "hash",
    nombre: "Organizador",
    apellido: "Perez",
    fecha_nacimiento: birthDate,
    pais_id: countryId,
    provincia_id: provinceId,
    ciudad_id: cityId,
    activo: true,
    debe_cambiar_password: true,
    password_actualizado_en: null,
    created_at: createdAt,
    updated_at: updatedAt,
};

describe("UserModel", () => {
    it("mapea la fila de usuarios a la entidad", () => {
        const user = toUser(row);

        expect(user).toMatchObject({
            id,
            name: "Organizador",
            email: "org@sprody.test",
            passwordHash: "hash",
            active: true,
            mustChangePassword: true,
            passwordUpdatedAt: null,
            lastName: "Perez",
            birthDate,
            countryId,
            provinceId,
            cityId,
        });
    });

    it("mapea la entidad a la fila de usuarios", () => {
        const user = toUser(row);

        expect(toUserModel(user, { createdAt, updatedAt })).toEqual(row);
    });
});
