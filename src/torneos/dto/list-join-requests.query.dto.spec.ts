import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { ListJoinRequestsQueryDto } from './list-join-requests.query.dto.js';

const parse = (plain: object) => plainToInstance(ListJoinRequestsQueryDto, plain);
const errors = async (plain: object) =>
  (await validate(parse(plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);

describe('ListJoinRequestsQueryDto', () => {
  it('defaults page=1 y limit=10, sin filtro de estado', async () => {
    expect(parse({})).toMatchObject({ page: 1, limit: 10 });
    expect(parse({}).estado).toBeUndefined();
    expect(await errors({})).toEqual([]);
  });

  it('límites de page y limit', async () => {
    expect(await errors({ page: '0' })).toEqual(['page']);
    expect(await errors({ page: '201' })).toEqual(['page']);
    expect(await errors({ page: '1.5' })).toEqual(['page']);
    expect(await errors({ page: 'abc' })).toEqual(['page']);
    expect(await errors({ limit: '0' })).toEqual(['limit']);
    expect(await errors({ limit: '51' })).toEqual(['limit']);
    expect(await errors({ limit: '50' })).toEqual([]);
  });

  it('estado: solo pendiente, aceptada o rechazada; vacío se ignora', async () => {
    for (const estado of ['pendiente', 'aceptada', 'rechazada']) {
      expect(await errors({ estado })).toEqual([]);
    }
    expect(await errors({ estado: 'foo' })).toEqual(['estado']);
    expect(parse({ estado: '' }).estado).toBeUndefined();
    expect(await errors({ estado: '' })).toEqual([]);
  });

  it('busqueda: en blanco se ignora, mínimo 3 y máximo 100; parámetros extra se rechazan', async () => {
    expect(parse({ busqueda: '  ' }).busqueda).toBeUndefined();
    expect(await errors({ busqueda: 'ab' })).toEqual(['busqueda']);
    expect(await errors({ busqueda: 'x'.repeat(101) })).toEqual(['busqueda']);
    expect(await errors({ busqueda: 'ana@' })).toEqual([]);
    expect(await errors({ email: 'x' })).toEqual(['email']);
  });
});
