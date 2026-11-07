import { UUID } from "crypto";

export interface IRole {
    readonly id: UUID;
    readonly name: "SADMIN" | "ADMIN" | "SUPERVISOR" | "JUGADOR" | "INVITADO";
}
