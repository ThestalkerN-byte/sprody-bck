import { type TemplateUsability } from '../../domain/scoring-template/template-usability.js';
import { type FieldError } from '../auth/errors.js';

/** Mismo mensaje para inexistente, inactiva y personalizada de otro organizador (d25). */
export const TEMPLATE_UNAVAILABLE_MESSAGE = 'La plantilla no existe o no está disponible';
export const TEMPLATE_WRONG_SPORT_MESSAGE = 'La plantilla no corresponde al deporte del torneo';
export const CURRENT_TEMPLATE_WRONG_SPORT_MESSAGE =
  'La plantilla del torneo es de otro deporte: elegí una del nuevo deporte';
export const CURRENT_TEMPLATE_UNAVAILABLE_MESSAGE =
  'La plantilla del torneo ya no está disponible: elegí una del nuevo deporte';
export const TEMPLATE_LOCKED_MESSAGE =
  'No se puede cambiar la plantilla: el torneo ya tiene partidos jugados';

/**
 * Error de `plantillaId` para una plantilla elegida, o null si sirve. Con el deporte inválido
 * no se informa `wrong-sport` (ya hay un error en `deporteId`).
 */
export function chosenTemplateError(
  usability: TemplateUsability,
  sportValid: boolean,
): FieldError | null {
  if (usability === 'unavailable') {
    return { field: 'plantillaId', message: TEMPLATE_UNAVAILABLE_MESSAGE };
  }
  if (usability === 'wrong-sport' && sportValid) {
    return { field: 'plantillaId', message: TEMPLATE_WRONG_SPORT_MESSAGE };
  }
  return null;
}

/** Error de `plantillaId` cuando cambia el deporte y la plantilla actual ya no sirve. */
export function currentTemplateError(usability: TemplateUsability): FieldError | null {
  if (usability === 'ok') return null;
  return {
    field: 'plantillaId',
    message:
      usability === 'wrong-sport'
        ? CURRENT_TEMPLATE_WRONG_SPORT_MESSAGE
        : CURRENT_TEMPLATE_UNAVAILABLE_MESSAGE,
  };
}
