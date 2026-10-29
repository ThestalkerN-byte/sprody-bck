import { passwordPolicyError } from "./password-policy.js";

describe("passwordPolicyError", () => {
    it("acepta una clave con letra y número", () => {
        expect(passwordPolicyError("Secreta1")).toBeNull();
    });

    it("rechaza una clave corta o sin número", () => {
        expect(passwordPolicyError("secreta")).toBe(
            "Debe tener al menos 8 caracteres, una letra y un número",
        );
    });
});
