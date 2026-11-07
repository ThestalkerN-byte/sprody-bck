import { AuthApplicationError } from '../auth/errors.js';

export abstract class UserApplicationError extends AuthApplicationError {}

export class UserNotFoundError extends UserApplicationError {
  constructor() {
    super('El usuario no existe');
  }
}

export class NotAllowedToUpdateRolesError extends UserApplicationError {
  constructor() {
    super('Solo un superadministrador puede modificar los roles de un usuario');
  }
}

export class CannotRemoveOwnSuperadminError extends UserApplicationError {
  constructor() {
    super('No podés quitarte a vos mismo el rol SADMIN');
  }
}

export class NotAllowedToUpdateProfileError extends UserApplicationError {
  constructor() {
    super('No podés modificar el perfil de otro usuario');
  }
}
