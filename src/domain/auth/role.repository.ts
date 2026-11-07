import { UUID } from "crypto";

export abstract class RoleRepository {
    abstract findNamesByUserId(userId: UUID): Promise<string[]>;
    abstract findIdByName(name: string): Promise<UUID | null>;
}
