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
const fields = async (
  cls: new () => object,
  plain: object,
  whitelist = false,
) =>
  (
    await validate(
      plainToInstance(cls, plain),
      whitelist ? { whitelist: true, forbidNonWhitelisted: true } : {},
    )
  ).map((e) => e.property);

describe('CreateTournamentDto', () => {
  it('acepta un alta válida y recorta el nombre', async () => {
    expect(await fields(CreateTournamentDto, valid)).toEqual([]);
    expect(plainToInstance(CreateTournamentDto, valid).nombre).toBe('Copa');
  });

  it('rechaza campos faltantes, enum inválido y rondas fuera de rango', async () => {
    expect(await fields(CreateTournamentDto, {})).toEqual(
      expect.arrayContaining([
        'nombre',
        'deporteId',
        'formato',
        'visibilidad',
        'cantidadRondas',
      ]),
    );
    expect(
      await fields(CreateTournamentDto, { ...valid, formato: 'copa' }),
    ).toEqual(['formato']);
    expect(
      await fields(CreateTournamentDto, { ...valid, cantidadRondas: 0 }),
    ).toEqual(['cantidadRondas']);
    expect(
      await fields(CreateTournamentDto, { ...valid, cantidadRondas: 101 }),
    ).toEqual(['cantidadRondas']);
  });

  it('rechaza campos desconocidos con la validación global', async () => {
    expect(
      await fields(CreateTournamentDto, { ...valid, organizadorId: 'x' }, true),
    ).toEqual(['organizadorId']);
  });
});

describe('UpdateTournamentDto', () => {
  it('acepta null en ciudad, complejo y fechaLimitePronosticos', async () => {
    expect(
      await fields(UpdateTournamentDto, {
        ciudad: null,
        complejo: null,
        fechaLimitePronosticos: null,
      }),
    ).toEqual([]);
  });

  it('rechaza null en campos no vaciables y valores inválidos', async () => {
    expect(
      await fields(UpdateTournamentDto, {
        nombre: null,
        formato: 'x',
        cantidadRondas: 0,
      }),
    ).toEqual(expect.arrayContaining(['nombre', 'formato', 'cantidadRondas']));
    expect(
      await fields(UpdateTournamentDto, { fechaLimitePronosticos: 'mañana' }),
    ).toEqual(['fechaLimitePronosticos']);
  });

  it('acepta un body parcial y rechaza campos desconocidos', async () => {
    expect(await fields(UpdateTournamentDto, { nombre: 'Copa 2027' })).toEqual(
      [],
    );
    expect(
      await fields(UpdateTournamentDto, { organizadorId: 'x' }, true),
    ).toEqual(['organizadorId']);
  });

  it('plantillaId: acepta un UUID o null; rechaza lo demás', async () => {
    expect(
      await fields(UpdateTournamentDto, { plantillaId: '8e7d6c5b-4a39-4281-9f0e-1d2c3b4a5968' }, true),
    ).toEqual([]);
    expect(await fields(UpdateTournamentDto, { plantillaId: null }, true)).toEqual([]);
    expect(await fields(UpdateTournamentDto, { plantillaId: 'x' }, true)).toEqual(['plantillaId']);
    expect(await fields(UpdateTournamentDto, { plantillaId: 5 }, true)).toEqual(['plantillaId']);
  });
});

describe('nombre y descripcion: texto seguro', () => {
  it('rechaza caracteres de control y overrides bidi en nombre y descripcion', async () => {
    expect(await fields(CreateTournamentDto, { ...valid, nombre: 'Copa\u202Eabc' })).toEqual(['nombre']);
    expect(await fields(CreateTournamentDto, { ...valid, nombre: 'Copa\nB' })).toEqual(['nombre']);
    expect(await fields(CreateTournamentDto, { ...valid, descripcion: 'a\u0007b' })).toEqual(['descripcion']);
    expect(await fields(CreateTournamentDto, { ...valid, descripcion: 'a\u2066b' })).toEqual(['descripcion']);
    expect(await fields(UpdateTournamentDto, { nombre: 'x\u202Dy' })).toEqual(['nombre']);
    expect(await fields(UpdateTournamentDto, { descripcion: 'x\u0000y' })).toEqual(['descripcion']);
  });

  it('la descripcion acepta saltos de línea y texto con acentos', async () => {
    expect(await fields(CreateTournamentDto, { ...valid, descripcion: 'Línea 1\nLínea 2 ñ' })).toEqual([]);
  });

  it('una descripcion vacía o solo espacios se guarda como null', async () => {
    expect(plainToInstance(CreateTournamentDto, { ...valid, descripcion: '   ' }).descripcion).toBeNull();
    expect(plainToInstance(UpdateTournamentDto, { descripcion: '' }).descripcion).toBeNull();
    expect(await fields(UpdateTournamentDto, { descripcion: '  ' })).toEqual([]);
  });
});

describe('costoInscripcion y aliasTransferencia', () => {
  const both = [CreateTournamentDto, UpdateTournamentDto] as const;
  const base = (cls: (typeof both)[number]) => (cls === CreateTournamentDto ? valid : {});

  it.each(both)('%o: acepta entero en rango, null y ausencia', async (cls) => {
    for (const costoInscripcion of [1, 5000, 999_999_999, null, undefined]) {
      expect(await fields(cls, { ...base(cls), costoInscripcion }, true)).toEqual([]);
    }
  });

  it.each(both)('%o: rechaza 0, negativos, > máximo, decimales y textos', async (cls) => {
    for (const costoInscripcion of [0, -1, 1_000_000_000, 1500.5, '5000']) {
      expect(await fields(cls, { ...base(cls), costoInscripcion }, true)).toEqual(['costoInscripcion']);
    }
  });

  it.each(both)('%o: alias recortado; vacío o solo espacios = null', async (cls) => {
    expect(plainToInstance(cls, { ...base(cls), aliasTransferencia: '  mi.alias-1  ' }).aliasTransferencia).toBe(
      'mi.alias-1',
    );
    expect(plainToInstance(cls, { ...base(cls), aliasTransferencia: '   ' }).aliasTransferencia).toBeNull();
    expect(plainToInstance(cls, { ...base(cls), aliasTransferencia: '' }).aliasTransferencia).toBeNull();
    expect(await fields(cls, { ...base(cls), aliasTransferencia: '  ' }, true)).toEqual([]);
    expect(await fields(cls, { ...base(cls), aliasTransferencia: null }, true)).toEqual([]);
    expect(plainToInstance(cls, { ...base(cls), aliasTransferencia: 'TORNEO.Sprody.MP' }).aliasTransferencia).toBe(
      'TORNEO.Sprody.MP',
    );
  });

  it.each(both)('%o: alias con formato inválido es 400 con el mensaje único', async (cls) => {
    for (const aliasTransferencia of ['abcde', 'mi alias', 'año.torneo', 'mi_alias', '1'.repeat(21), '1'.repeat(23), 'a'.repeat(23), 5]) {
      const errors = await validate(plainToInstance(cls, { ...base(cls), aliasTransferencia }));
      expect(errors.map((e) => e.property)).toEqual(['aliasTransferencia']);
    }
    const [error] = await validate(plainToInstance(cls, { ...base(cls), aliasTransferencia: 'mi alias' }));
    expect(Object.values(error.constraints ?? {})).toEqual([
      'Debe ser un alias (6 a 20 letras, números, punto o guion) o un CBU/CVU de 22 dígitos',
    ]);
  });

  it('un body de PATCH con solo costoInscripcion: null es válido', async () => {
    expect(await fields(UpdateTournamentDto, { costoInscripcion: null }, true)).toEqual([]);
  });
});
