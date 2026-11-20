import { SetMetadata } from '@nestjs/common';

export const IS_OPTIONAL_AUTH_KEY = 'isOptionalAuth';

/**
 * La ruta acepta pedidos anónimos: si llega un token válido se carga `request.auth`;
 * si no hay token, o es inválido o expiró, el pedido sigue como anónimo (sin 401).
 */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH_KEY, true);
