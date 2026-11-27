import { describe, expect, it, vi } from 'vitest';
import { PgScoringTemplateRepository } from './pg-scoring-template.repository.js';

const SPORT = '55555555-5555-4555-8555-555555555555';
const ME = '22222222-2222-4222-8222-222222222222';
const A = '66666666-6666-4666-8666-666666666666';
const B = '77777777-7777-4777-8777-777777777777';
const base = { deporte_id: SPORT, descripcion: null, activa: true };

describe('PgScoringTemplateRepository', () => {
  it('una consulta parametrizada; agrupa las reglas por plantilla respetando el orden', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        { ...base, id: A, organizador_id: null, nombre: 'Clásica', codigo: 'acierto_ganador', puntos: 1 },
        { ...base, id: A, organizador_id: null, nombre: 'Clásica', codigo: 'resultado_exacto', puntos: 3 },
        { ...base, id: B, organizador_id: ME, nombre: 'Mía', codigo: null, puntos: null },
      ],
    });
    const repo = new PgScoringTemplateRepository({ query } as never);

    const res = await repo.listVisible({ sportId: SPORT as never, viewerId: ME as never, all: false });

    expect(query).toHaveBeenCalledTimes(1);
    const [sql, params] = query.mock.calls[0];
    expect(params).toEqual([SPORT, ME, false]);
    expect(sql).toMatch(/\$3::boolean OR p\.organizador_id IS NULL OR p\.organizador_id = \$2/);
    expect(res.map((r) => [r.template.id, r.template.isSystem, r.rules])).toEqual([
      [A, true, { exact: 3, winner: 1 }],
      // Sin reglas: 0/0 (D12).
      [B, false, { exact: 0, winner: 0 }],
    ]);
  });

  it('sin deporte manda null', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    await new PgScoringTemplateRepository({ query } as never).listVisible({ viewerId: ME as never, all: true });
    expect(query.mock.calls[0][1]).toEqual([null, ME, true]);
  });
});
