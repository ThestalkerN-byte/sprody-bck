import { describe, expect, it } from 'vitest';
import { containsPattern, prefixPattern } from './sql-like.js';

describe('sql-like', () => {
  it('containsPattern escapa \\, % y _', () => {
    expect(containsPattern('a_b%c\\d')).toBe('%a\\_b\\%c\\\\d%');
  });

  it('prefixPattern escapa igual y solo agrega % al final', () => {
    expect(prefixPattern('Juan Pé')).toBe('Juan Pé%');
    expect(prefixPattern('100%_')).toBe('100\\%\\_%');
  });
});
