import { isIP } from 'net';

/** Nombres que Express acepta como subredes predefinidas. */
const NAMED_SUBNETS = new Set(['loopback', 'linklocal', 'uniquelocal']);

export type TrustProxySetting = number | string[];

export class InvalidTrustProxyError extends Error {
  constructor(detail: string) {
    super(`TRUST_PROXY inválido: ${detail}`);
    this.name = 'InvalidTrustProxyError';
  }
}

function isIpOrCidr(entry: string): boolean {
  if (NAMED_SUBNETS.has(entry)) return true;
  const [address, prefix, ...rest] = entry.split('/');
  if (rest.length > 0 || !address) return false;
  const version = isIP(address);
  if (version === 0) return false;
  if (prefix === undefined) return true;
  if (!/^\d{1,3}$/.test(prefix)) return false;
  const bits = Number(prefix);
  return bits <= (version === 4 ? 32 : 128);
}

/**
 * Interpreta TRUST_PROXY para `app.set('trust proxy', …)`.
 * - Sin definir o vacío: undefined (no se confía en ningún proxy; req.ip es la IP del socket).
 * - Entero >= 0: cantidad de saltos de proxy delante de la app.
 * - Lista separada por comas de IPs, CIDRs o loopback/linklocal/uniquelocal.
 * - 'true' se rechaza: confiaría en cualquier X-Forwarded-For y cualquier cliente
 *   podría falsificar su IP para esquivar el límite de pedidos por IP.
 */
export function parseTrustProxy(raw: string | undefined): TrustProxySetting | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  if (value.toLowerCase() === 'true') {
    throw new InvalidTrustProxyError(
      "'true' confía en cualquier X-Forwarded-For y permite falsificar la IP del cliente para saltear el límite de pedidos. Usá la cantidad de saltos (ej. 1) o las IPs/CIDRs del proxy.",
    );
  }
  if (/^\d+$/.test(value)) return Number(value);
  const entries = value.split(',').map((entry) => entry.trim()).filter(Boolean);
  const invalid = entries.filter((entry) => !isIpOrCidr(entry));
  if (entries.length === 0 || invalid.length > 0) {
    throw new InvalidTrustProxyError(
      `se esperaba un entero de saltos o IPs/CIDRs separados por coma; valores no válidos: ${invalid.join(', ') || value}`,
    );
  }
  return entries;
}
