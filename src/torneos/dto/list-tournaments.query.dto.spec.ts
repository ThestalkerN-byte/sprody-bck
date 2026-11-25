import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { ListTournamentsQueryDto } from './list-tournaments.query.dto.js';

const parse = (plain: object) =>
  plainToInstance(ListTournamentsQueryDto, plain);
const errors = async (plain: object) =>
  (
    await validate(parse(plain), {
      whitelist: true,
      forbidNonWhitelisted: true,
    })
  ).map((e) => e.property);

describe('ListTournamentsQueryDto', () => {
  it('aplica defaults page=1 y limit=12', async () => {
    const dto = parse({});
    expect(dto.page).toBe(1);
    expect(dto.limit).toBe(12);
    expect(await errors({})).toEqual([]);
  });

  it('convierte page y limit desde string', async () => {
    const dto = parse({ page: '3', limit: '20' });
    expect(dto.page).toBe(3);
    expect(dto.limit).toBe(20);
  });

  it('rechaza page y limit fuera de rango o no numéricos', async () => {
    expect(await errors({ limit: '0' })).toEqual(['limit']);
    expect(await errors({ limit: '51' })).toEqual(['limit']);
    expect(await errors({ page: '0' })).toEqual(['page']);
    expect(await errors({ page: 'abc' })).toEqual(['page']);
    expect(await errors({ page: '201' })).toEqual(['page']);
    expect(await errors({ page: '200' })).toEqual([]);
    expect(await errors({ page: '1.5' })).toEqual(['page']);
  });

  it('valida deporteId y tipo', async () => {
    expect(await errors({ deporteId: 'x' })).toEqual(['deporteId']);
    expect(await errors({ tipo: 'otro' })).toEqual(['tipo']);
    expect(
      await errors({
        tipo: 'privado',
        deporteId: '55555555-5555-4555-8555-555555555555',
      }),
    ).toEqual([]);
  });

  it('parsea booleanos estrictos', async () => {
    expect(parse({ soloMisTorneos: 'true' }).soloMisTorneos).toBe(true);
    expect(parse({ soloMisTorneos: 'false' }).soloMisTorneos).toBe(false);
    expect(parse({ todos: 'true' }).todos).toBe(true);
    expect(await errors({ soloMisTorneos: '1' })).toEqual(['soloMisTorneos']);
    expect(await errors({ todos: 'si' })).toEqual(['todos']);
  });

  it('busqueda: recorta, ignora vacía y valida largo', async () => {
    expect(parse({ busqueda: '  copa  ' }).busqueda).toBe('copa');
    expect(parse({ busqueda: '   ' }).busqueda).toBeUndefined();
    expect(await errors({ busqueda: '   ' })).toEqual([]);
    expect(await errors({ busqueda: 'a' })).toEqual(['busqueda']);
    expect(await errors({ busqueda: 'ab' })).toEqual(['busqueda']);
    expect(await errors({ busqueda: 'abc' })).toEqual([]);
    expect(await errors({ busqueda: 'a'.repeat(101) })).toEqual(['busqueda']);
    expect(await errors({ busqueda: ['a', 'b'] })).toEqual(['busqueda']);
  });

  it('rechaza parámetros desconocidos', async () => {
    expect(await errors({ organizadorId: 'x' })).toEqual(['organizadorId']);
  });
});
