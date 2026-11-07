export interface FieldError {
  field: string;
  message: string;
}

export abstract class AuthApplicationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class InvalidCredentialsError extends AuthApplicationError {
  constructor() {
    super('Credenciales inválidas');
  }
}

export class InactiveAccountError extends AuthApplicationError {
  constructor() {
    super('La cuenta está inactiva');
  }
}

export class EmailAlreadyRegisteredError extends AuthApplicationError {
  constructor() {
    super('El correo ya está registrado');
  }
}

export class InvalidSessionError extends AuthApplicationError {
  constructor() {
    super('Sesión inválida');
  }
}

export class InvalidResetLinkError extends AuthApplicationError {
  constructor() {
    super('El enlace para restablecer la contraseña no es válido');
  }
}

export class NotAuthenticatedError extends AuthApplicationError {
  constructor() {
    super('Debes iniciar sesión');
  }
}

export class ValidationFailedError extends AuthApplicationError {
  constructor(readonly errors: FieldError[]) {
    super('Datos inválidos');
  }
}
