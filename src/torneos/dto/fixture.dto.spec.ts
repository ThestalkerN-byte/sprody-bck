import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateTeamDto } from './create-team.dto.js';
import { ListMatchesQueryDto } from './list-matches.query.dto.js';
import { CreateMatchDto, DeleteMatchQueryDto, UpdateMatchDto } from './match.dto.js';

const U = '44444444-4444-4444-8444-444444444444';

async function errorsOf<T extends object>(cls: new () => T, plain: object) {
  const dto = plainToInstance(cls, plain);
  return { dto, errors: (await validate(dto)).map((e) => e.property) };
}

describe('DTOs de fixture', () => {
  it('CreateTeamDto: recorta, exige nombre, máximo 120 y sin caracteres de control', async () => {
    expect((await errorsOf(CreateTeamDto, { nombre: '  Pumas ' })).dto.nombre).toBe('Pumas');
    expect((await errorsOf(CreateTeamDto, { nombre: '  ' })).errors).toEqual(['nombre']);
    expect((await errorsOf(CreateTeamDto, { nombre: 'x'.repeat(121) })).errors).toEqual(['nombre']);
    expect((await errorsOf(CreateTeamDto, { nombre: 'Pu‮mas' })).errors).toEqual(['nombre']);
  });

  it('CreateMatchDto: UUIDs obligatorios y fecha ISO opcional', async () => {
    expect((await errorsOf(CreateMatchDto, { localId: U, visitanteId: U })).errors).toEqual([]);
    expect((await errorsOf(CreateMatchDto, { localId: 'x', visitanteId: U, fecha: 'mañana' })).errors).toEqual([
      'localId',
      'fecha',
    ]);
    expect((await errorsOf(CreateMatchDto, { localId: U, visitanteId: U, fecha: null })).errors).toEqual([]);
  });

  it('UpdateMatchDto: todo opcional', async () => {
    expect((await errorsOf(UpdateMatchDto, {})).errors).toEqual([]);
    expect((await errorsOf(UpdateMatchDto, { localId: 'no' })).errors).toEqual(['localId']);
  });

  it('ListMatchesQueryDto: jornada entera entre 1 y 100', async () => {
    expect((await errorsOf(ListMatchesQueryDto, { jornada: '2' })).dto.jornada).toBe(2);
    for (const jornada of ['0', '101', '1.5', 'abc']) {
      expect((await errorsOf(ListMatchesQueryDto, { jornada })).errors).toEqual(['jornada']);
    }
  });

  it('DeleteMatchQueryDto: borrarPronosticos solo true/false ("false" no se vuelve true)', async () => {
    expect((await errorsOf(DeleteMatchQueryDto, {})).dto.borrarPronosticos).toBeUndefined();
    expect((await errorsOf(DeleteMatchQueryDto, { borrarPronosticos: 'true' })).dto.borrarPronosticos).toBe(true);
    expect((await errorsOf(DeleteMatchQueryDto, { borrarPronosticos: 'false' })).dto.borrarPronosticos).toBe(false);
    for (const borrarPronosticos of ['si', '1', '', 'TRUE']) {
      expect((await errorsOf(DeleteMatchQueryDto, { borrarPronosticos })).errors).toEqual(['borrarPronosticos']);
    }
  });
});
