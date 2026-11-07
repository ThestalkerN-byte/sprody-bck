import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CreateTournamentDto } from './create-tournament.dto.js';
import { UpdateTournamentDto } from './update-tournament.dto.js';

const valid = {
  nombre: ' Copa ',
  deporteId: '55555555-5555-4555-8555-555555555555',
  formato: 'liga',
  visibilidad: 'publico',
  cantidadRondas: 3,
};
const fields = async (cls: new () => object, plain: object, whitelist = false) =>
  (await validate(plainToInstance(cls, plain), whitelist ? { whitelist: true, forbidNonWhitelisted: true } : {}))
    .map((e) => e.property);

describe('CreateTournamentDto', () => {
  it('acepta un alta válida y recorta el nombre', async () => {
    expect(await fields(CreateTournamentDto, valid)).toEqual([]);
    expect(plainToInstance(CreateTournamentDto, valid).nombre).toBe('Copa');
  });

  it('rechaza campos faltantes, enum inválido y rondas fuera de rango', async () => {
    expect(await fields(CreateTournamentDto, {})).toEqual(
      expect.arrayContaining(['nombre', 'deporteId', 'formato', 'visibilidad', 'cantidadRondas']),
    );
    expect(await fields(CreateTournamentDto, { ...valid, formato: 'copa' })).toEqual(['formato']);
    expect(await fields(CreateTournamentDto, { ...valid, cantidadRondas: 0 })).toEqual(['cantidadRondas']);
    expect(await fields(CreateTournamentDto, { ...valid, cantidadRondas: 101 })).toEqual(['cantidadRondas']);
  });

  it('rechaza campos desconocidos con la validación global', async () => {
    expect(await fields(CreateTournamentDto, { ...valid, organizadorId: 'x' }, true)).toEqual(['organizadorId']);
  });
});

describe('UpdateTournamentDto', () => {
  it('acepta null en ciudad, complejo y fechaLimitePronosticos', async () => {
    expect(
      await fields(UpdateTournamentDto, { ciudad: null, complejo: null, fechaLimitePronosticos: null }),
    ).toEqual([]);
  });

  it('rechaza null en campos no vaciables y valores inválidos', async () => {
    expect(await fields(UpdateTournamentDto, { nombre: null, formato: 'x', cantidadRondas: 0 })).toEqual(
      expect.arrayContaining(['nombre', 'formato', 'cantidadRondas']),
    );
    expect(await fields(UpdateTournamentDto, { fechaLimitePronosticos: 'mañana' })).toEqual(['fechaLimitePronosticos']);
  });

  it('acepta un body parcial y rechaza campos desconocidos', async () => {
    expect(await fields(UpdateTournamentDto, { nombre: 'Copa 2027' })).toEqual([]);
    expect(await fields(UpdateTournamentDto, { plantillaId: 'x' }, true)).toEqual(['plantillaId']);
  });
});
