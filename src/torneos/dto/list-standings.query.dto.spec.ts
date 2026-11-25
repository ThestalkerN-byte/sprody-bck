import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { ListStandingsQueryDto } from './list-standings.query.dto.js';

const parse = (plain: object) => plainToInstance(ListStandingsQueryDto, plain);
const errors = async (plain: object) =>
  (await validate(parse(plain), { whitelist: true, forbidNonWhitelisted: true })).map(
    (e) => e.property,
  );

describe('ListStandingsQueryDto', () => {
  it('aplica defaults page=1 y limit=20', async () => {
    const dto = parse({});
    expect(dto.page).toBe(1);
    expect(dto.limit).toBe(20);
    expect(await errors({})).toEqual([]);
  });

  it('rechaza page y limit fuera de rango o no enteros', async () => {
    expect(await errors({ page: '0' })).toEqual(['page']);
    expect(await errors({ page: '201' })).toEqual(['page']);
    expect(await errors({ page: '1.5' })).toEqual(['page']);
    expect(await errors({ limit: '0' })).toEqual(['limit']);
    expect(await errors({ limit: '101' })).toEqual(['limit']);
    expect(await errors({ limit: '100' })).toEqual([]);
  });

  it('busqueda: blanco se ignora, recorta, mínimo 3 y máximo 100', async () => {
    expect(parse({ busqueda: '   ' }).busqueda).toBeUndefined();
    expect(parse({ busqueda: '  ana ' }).busqueda).toBe('ana');
    expect(await errors({ busqueda: 'ab' })).toEqual(['busqueda']);
    expect(await errors({ busqueda: 'a'.repeat(101) })).toEqual(['busqueda']);
  });

  it('un parámetro desconocido es error', async () => {
    expect(await errors({ email: 'x' })).toEqual(['email']);
  });
});
