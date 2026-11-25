import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { ListParticipantsQueryDto } from './list-participants.query.dto.js';

const parse = (plain: object) => plainToInstance(ListParticipantsQueryDto, plain);
const errors = async (plain: object) =>
  (await validate(parse(plain), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);

describe('ListParticipantsQueryDto', () => {
  it('defaults page=1 y limit=20', async () => {
    expect(parse({})).toMatchObject({ page: 1, limit: 20 });
    expect(await errors({})).toEqual([]);
  });

  it('límites de page y limit', async () => {
    expect(await errors({ page: '0' })).toEqual(['page']);
    expect(await errors({ page: '201' })).toEqual(['page']);
    expect(await errors({ limit: '101' })).toEqual(['limit']);
    expect(await errors({ limit: '2.5' })).toEqual(['limit']);
    expect(await errors({ limit: '100' })).toEqual([]);
  });

  it('busqueda: en blanco se ignora, mínimo 3 y máximo 100; parámetros extra se rechazan', async () => {
    expect(parse({ busqueda: '  ' }).busqueda).toBeUndefined();
    expect(await errors({ busqueda: 'ab' })).toEqual(['busqueda']);
    expect(await errors({ busqueda: 'x'.repeat(101) })).toEqual(['busqueda']);
    expect(await errors({ busqueda: 'ana@' })).toEqual([]);
    expect(await errors({ email: 'x' })).toEqual(['email']);
  });
});
