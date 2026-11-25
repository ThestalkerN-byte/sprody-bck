import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { BulkPredictionDto, MatchResultDto, MyPredictionsQueryDto, UpsertPredictionDto } from './prediction.dto.js';

const U = '44444444-4444-4444-8444-444444444444';
const V = '55555555-5555-4555-8555-555555555555';

async function errorsOf<T extends object>(cls: new () => T, plain: object) {
  const dto = plainToInstance(cls, plain);
  return { dto, errors: (await validate(dto)).map((e) => e.property) };
}

describe('DTOs de pronósticos y resultados', () => {
  it('marcadores enteros entre 0 y 99', async () => {
    expect((await errorsOf(UpsertPredictionDto, { marcadorLocal: 0, marcadorVisitante: 99 })).errors).toEqual([]);
    for (const bad of [-1, 100, 1.5, '2']) {
      expect((await errorsOf(UpsertPredictionDto, { marcadorLocal: bad, marcadorVisitante: 0 })).errors).toEqual([
        'marcadorLocal',
      ]);
      expect((await errorsOf(MatchResultDto, { marcadorLocal: 0, marcadorVisitante: bad })).errors).toEqual([
        'marcadorVisitante',
      ]);
    }
  });

  it('usuarioId opcional y UUID', async () => {
    expect((await errorsOf(UpsertPredictionDto, { marcadorLocal: 1, marcadorVisitante: 0, usuarioId: 'x' })).errors).toEqual([
      'usuarioId',
    ]);
  });

  it('bulk: entre 1 y 50, sin partidos repetidos y cada ítem validado', async () => {
    const item = (partidoId: string) => ({ partidoId, marcadorLocal: 1, marcadorVisitante: 0 });
    expect((await errorsOf(BulkPredictionDto, { pronosticos: [item(U), item(V)] })).errors).toEqual([]);
    expect((await errorsOf(BulkPredictionDto, { pronosticos: [] })).errors).toEqual(['pronosticos']);
    expect((await errorsOf(BulkPredictionDto, { pronosticos: [item(U), item(U)] })).errors).toEqual(['pronosticos']);
    const many = Array.from({ length: 51 }, (_, i) => item(`44444444-4444-4444-8444-${String(i).padStart(12, '0')}`));
    expect((await errorsOf(BulkPredictionDto, { pronosticos: many })).errors).toEqual(['pronosticos']);
    expect(
      (await errorsOf(BulkPredictionDto, { pronosticos: [{ partidoId: U, marcadorLocal: 120, marcadorVisitante: 0 }] }))
        .errors,
    ).toEqual(['pronosticos']);
  });

  it('jornada de mis pronósticos: opcional, entero 1..100', async () => {
    expect((await errorsOf(MyPredictionsQueryDto, {})).errors).toEqual([]);
    expect((await errorsOf(MyPredictionsQueryDto, { jornada: '0' })).errors).toEqual(['jornada']);
  });
});
