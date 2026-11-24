import { applyDecorators } from '@nestjs/common';
import { ApiResponse, type ApiResponseSchemaHost } from '@nestjs/swagger';

type SchemaObject = NonNullable<ApiResponseSchemaHost['schema']>;

export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 429;

const DESCRIPTIONS: Record<ErrorStatus, string> = {
  400: 'Datos inválidos',
  401: 'Sin sesión o sesión inválida',
  403: 'Sin permisos',
  404: 'No existe',
  409: 'Conflicto con el estado actual',
  429: 'Demasiadas solicitudes; reintentá en un minuto',
};

const NAMES: Record<ErrorStatus, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  429: 'Too Many Requests',
};

function schemaFor(status: ErrorStatus): SchemaObject {
  if (status === 400) {
    return {
      type: 'object',
      properties: {
        statusCode: { type: 'number', example: 400 },
        message: { type: 'string', example: 'Datos inválidos' },
        errors: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              field: { type: 'string', example: 'nombre' },
              message: { type: 'string', example: 'Es obligatorio' },
            },
          },
        },
      },
    };
  }

  return {
    type: 'object',
    properties: {
      statusCode: { type: 'number', example: status },
      message: { type: 'string', example: DESCRIPTIONS[status] },
      error: { type: 'string', example: NAMES[status] },
    },
  };
}

/**
 * Documenta en Swagger las respuestas de error de una ruta con el formato real de la API.
 * En rutas con @Roles el 403 ya lo agrega ese decorador: no lo repitas acá.
 */
export function ApiErrors(...statuses: ErrorStatus[]) {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({ status, description: DESCRIPTIONS[status], schema: schemaFor(status) }),
    ),
  );
}
