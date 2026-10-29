export class DuplicateEmailError extends Error {
    constructor() {
        super("El correo ya está registrado");
        this.name = "DuplicateEmailError";
    }
}
