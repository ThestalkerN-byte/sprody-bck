import { UUID } from "crypto";

export abstract class RoleRepository {
    abstract findNamesByUserId(userId: UUID): Promise<string[]>;
    abstract findIdByName(name: string): Promise<UUID | null>;
    /** Devuelve nombre -> id de los roles que existen entre los nombres pedidos. */
    abstract findIdsByNames(names: string[]): Promise<Map<string, UUID>>;
    /** Reemplaza (borra e inserta) los roles del usuario en una sola transacción. */
    abstract replaceForUser(userId: UUID, roleIds: UUID[]): Promise<void>;
}
