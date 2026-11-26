import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { SearchUsersQueryDto } from './search-users.query.dto.js';

const parse = (plain: object) => plainToInstance(SearchUsersQueryDto, plain);
const errors = async (plain: object) =>
  (await validate(parse(plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);

describe('SearchUsersQueryDto', () => {
  it('busqueda es obligatoria; en blanco cuenta como faltante', async () => {
    expect(await errors({})).toEqual(['busqueda']);
    expect(await errors({ busqueda: '   ' })).toEqual(['busqueda']);
  });

  it('busqueda: se recorta, mínimo 3 y máximo 100', async () => {
    expect(await errors({ busqueda: '  ab ' })).toEqual(['busqueda']);
    expect(await errors({ busqueda: 'x'.repeat(101) })).toEqual(['busqueda']);
    expect(parse({ busqueda: '  ana  ' }).busqueda).toBe('ana');
    expect(await errors({ busqueda: 'ana' })).toEqual([]);
  });

  it('limit: default 10, entre 1 y 20, entero', async () => {
    expect(parse({ busqueda: 'ana' }).limit).toBe(10);
    expect(await errors({ busqueda: 'ana', limit: '0' })).toEqual(['limit']);
    expect(await errors({ busqueda: 'ana', limit: '21' })).toEqual(['limit']);
    expect(await errors({ busqueda: 'ana', limit: 'x' })).toEqual(['limit']);
    expect(await errors({ busqueda: 'ana', limit: '20' })).toEqual([]);
  });

  it('rechaza parámetros extra (no hay paginado)', async () => {
    expect(await errors({ busqueda: 'ana', page: '2' })).toEqual(['page']);
  });
});
