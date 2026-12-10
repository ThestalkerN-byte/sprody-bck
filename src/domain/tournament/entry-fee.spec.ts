import { describe, expect, it } from 'vitest';
import { isValidEntryFee, isValidTransferAlias, TRANSFER_ALIAS_PATTERN } from './entry-fee.js';

describe('entry-fee', () => {
  it.each([
    [0, false],
    [1, true],
    [999_999_999, true],
    [1_000_000_000, false],
    [-5, false],
    [1500.5, false],
    [Number.NaN, false],
  ])('costo %s → %s', (value, ok) => {
    expect(isValidEntryFee(value)).toBe(ok);
  });

  it.each([
    ['abcde', false],
    ['abcdef', true],
    ['a'.repeat(20), true],
    ['a'.repeat(21), false],
    ['TORNEO.Sprody.MP', true],
    ['mi.alias-1', true],
    ['123456', true],
    ['1'.repeat(21), false],
    ['1'.repeat(22), true],
    ['1'.repeat(23), false],
    ['mi alias', false],
    ['año.torneo', false],
    ['canción.mp', false],
    ['mi_alias', false],
    ['mi@alias', false],
    [' mi.alias', false],
    ['', false],
  ])('alias %j → %s', (value, ok) => {
    expect(isValidTransferAlias(value)).toBe(ok);
  });

  it('la regex es la acordada con la base y el front', () => {
    expect(TRANSFER_ALIAS_PATTERN.source).toBe('^(?:[A-Za-z0-9.-]{6,20}|[0-9]{22})$');
  });
});
