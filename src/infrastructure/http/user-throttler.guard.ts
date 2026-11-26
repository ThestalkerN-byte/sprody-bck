import { applyDecorators, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Throttle, ThrottlerGuard, type ThrottlerOptions } from '@nestjs/throttler';
import type { AuthContext } from '../../auth/auth-request.js';

/**
 * Límite de pedidos global de la API (APP_GUARD, registrado en AuthModule después de
 * JwtAuthGuard/MustChangePasswordGuard/RolesGuard para que `request.auth` ya esté resuelto).
 *
 * Cuenta por usuario cuando hay sesión y por IP cuando no:
 * - varios usuarios detrás de una misma IP (NAT de una oficina o facultad) tienen cupos propios;
 * - un usuario que cambia de IP sigue compartiendo su cupo, así que rotar IPs no lo saltea;
 * - las rutas anónimas (login, registro, listados públicos) siguen limitadas por IP. Ver TRUST_PROXY.
 *
 * No se usa con @UseGuards: ya es global (regla de lint sprody/no-local-throttler-guard).
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const userId = (req.auth as AuthContext | undefined)?.user.id;
    return userId ? `usuario:${userId}` : `ip:${await super.getTracker(req)}`;
  }
}

/**
 * Límite por defecto para toda la API (por minuto; por usuario si hay sesión, si no por IP).
 * Las rutas sensibles bajan este valor con @Throttle.
 */
export const PEDIDOS_POR_MINUTO_DEFAULT = 120;

/** Nombre del throttler con cupo diario. Solo se aplica a las rutas marcadas con @CupoDiario. */
export const CUPO_DIARIO = 'diario';
const CUPO_DIARIO_KEY = 'sprody:cupo-diario';
const UN_DIA_MS = 86_400_000;

/**
 * Throttlers globales: `default` (por minuto, toda la API) y `diario` (por día, solo en rutas
 * con @CupoDiario; el resto lo saltea). El límite real del cupo diario lo fija cada ruta.
 */
export function throttlers(pedidosPorMinuto: number): ThrottlerOptions[] {
  return [
    { name: 'default', ttl: 60_000, limit: pedidosPorMinuto },
    {
      name: CUPO_DIARIO,
      ttl: UN_DIA_MS,
      limit: 1,
      skipIf: (context: ExecutionContext) =>
        Reflect.getMetadata(CUPO_DIARIO_KEY, context.getHandler()) !== true,
    },
  ];
}

/** Cupo de pedidos por día (por usuario si hay sesión, si no por IP) para una ruta puntual. */
export function CupoDiario(limit: number) {
  return applyDecorators(
    SetMetadata(CUPO_DIARIO_KEY, true),
    Throttle({ [CUPO_DIARIO]: { limit, ttl: UN_DIA_MS } }),
  );
}
