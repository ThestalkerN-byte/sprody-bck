export abstract class CatalogApplicationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class SportNotFoundError extends CatalogApplicationError {
  constructor() {
    super('El deporte no existe');
  }
}

export class SportNameTakenError extends CatalogApplicationError {
  constructor() {
    super('Ya existe un deporte con ese nombre');
  }
}

export class SportMarkerLockedError extends CatalogApplicationError {
  constructor() {
    super('No se puede cambiar el tipo de marcador de un deporte que ya usan torneos');
  }
}
