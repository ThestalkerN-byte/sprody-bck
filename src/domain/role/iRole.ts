import { UUID } from "crypto";

export interface IRole {
    readonly id: UUID;
    readonly name: "superadmin" | "organizador" | "supervisor" | "jugador";
}
