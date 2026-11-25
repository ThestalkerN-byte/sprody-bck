import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { AssignSupervisorDto } from './assign-supervisor.dto.js';

const fields = async (plain: object) =>
  (await validate(plainToInstance(AssignSupervisorDto, plain))).map(
    (e) => e.property,
  );

describe('AssignSupervisorDto', () => {
  it('acepta un UUID y rechaza faltante o mal formado', async () => {
    expect(
      await fields({ usuarioId: '22222222-2222-4222-8222-222222222222' }),
    ).toEqual([]);
    expect(await fields({})).toEqual(['usuarioId']);
    expect(await fields({ usuarioId: 'abc' })).toEqual(['usuarioId']);
  });
});
