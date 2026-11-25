import { describe, expect, it } from 'vitest';
import { InvalidTrustProxyError, parseTrustProxy } from './trust-proxy.js';

describe('parseTrustProxy', () => {
  it.each([undefined, '', '   '])('sin valor (%j) no configura trust proxy', (raw) => {
    expect(parseTrustProxy(raw)).toBeUndefined();
  });

  it('un entero son saltos de proxy', () => {
    expect(parseTrustProxy('1')).toBe(1);
    expect(parseTrustProxy(' 2 ')).toBe(2);
  });

  it('lista de IPs, CIDRs y subredes con nombre', () => {
    expect(parseTrustProxy('10.0.0.1, 172.16.0.0/12,::1,fd00::/8,loopback')).toEqual([
      '10.0.0.1',
      '172.16.0.0/12',
      '::1',
      'fd00::/8',
      'loopback',
    ]);
  });

  it.each(['true', 'TRUE', ' True '])('rechaza %j porque permite falsificar la IP', (raw) => {
    expect(() => parseTrustProxy(raw)).toThrow(InvalidTrustProxyError);
    expect(() => parseTrustProxy(raw)).toThrow(/falsificar/);
  });

  it.each(['false', 'abc', '10.0.0.1/33', '10.0.0.300', '1.5', '::1/129', '10.0.0.0/8/1', ','])(
    'rechaza %j',
    (raw) => {
      expect(() => parseTrustProxy(raw)).toThrow(InvalidTrustProxyError);
    },
  );
});
