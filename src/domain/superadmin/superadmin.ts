import { UUID } from "crypto";
import { User } from "../abstract/users/user.js";


export class SuperAdmin extends User {
    constructor(
        id: UUID,
        name: string,
        email: string,
        password: string,
    ) {
        super(id, name, email, password);
    }
}