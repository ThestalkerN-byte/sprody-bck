import { describe, expect, it } from 'vitest';
import {
  ENTRY_FEE_REQUIRED_MESSAGE,
  PRIVATE_ONLY_MESSAGE,
  TRANSFER_ALIAS_REQUIRED_MESSAGE,
  entryFeeErrors,
  fieldErrors,
  finalEntryFee,
  type EntryFeeSent,
} from './tournament-fields.js';
import { type TournamentVisibility } from '../../domain/tournament/iTournament.js';

type Current = { visibility: TournamentVisibility; entryFee: number | null; transferAlias: string | null };
const FREE: Current = { visibility: 'privado', entryFee: null, transferAlias: null };
const PAID: Current = { visibility: 'privado', entryFee: 5000, transferAlias: 'torneo.sprody.mp' };
const PUBLIC: Current = { visibility: 'publico', entryFee: null, transferAlias: null };

/** Simula el PATCH: estado final + errores. */
function patch(current: Current, body: EntryFeeSent & { visibility?: TournamentVisibility }) {
  const sent = { entryFee: body.entryFee, transferAlias: body.transferAlias };
  const final = finalEntryFee(current, sent, body.visibility ?? current.visibility);
  return { final, errors: entryFeeErrors(final, sent) };
}

const err = (field: string, message: string) => ({ field, message });

describe('finalEntryFee + entryFeeErrors (tabla del PATCH)', () => {
  it.each([
    ['gratis + costo y alias', FREE, { entryFee: 3000, transferAlias: 'a.b.c.d' }, { entryFee: 3000, transferAlias: 'a.b.c.d' }, []],
    ['gratis + solo costo', FREE, { entryFee: 3000 }, null, [err('aliasTransferencia', TRANSFER_ALIAS_REQUIRED_MESSAGE)]],
    ['gratis + solo alias', FREE, { transferAlias: 'a.b.c.d' }, null, [err('costoInscripcion', ENTRY_FEE_REQUIRED_MESSAGE)]],
    ['5000 + otro monto', PAID, { entryFee: 8000 }, { entryFee: 8000, transferAlias: 'torneo.sprody.mp' }, []],
    ['5000 + otro alias', PAID, { transferAlias: 'nuevo.alias' }, { entryFee: 5000, transferAlias: 'nuevo.alias' }, []],
    ['5000 + costo null (d4)', PAID, { entryFee: null }, { entryFee: null, transferAlias: null }, []],
    ['5000 + alias null', PAID, { transferAlias: null }, null, [err('aliasTransferencia', TRANSFER_ALIAS_REQUIRED_MESSAGE)]],
    ['5000 + costo null con alias', PAID, { entryFee: null, transferAlias: 'x.y.z.w' }, null, [err('costoInscripcion', ENTRY_FEE_REQUIRED_MESSAGE)]],
    ['5000 + a público (d6)', PAID, { visibility: 'publico' }, { entryFee: null, transferAlias: null }, []],
    ['5000 + a público con costo (d5)', PAID, { visibility: 'publico', entryFee: 5000 }, null, [err('costoInscripcion', PRIVATE_ONLY_MESSAGE)]],
    ['5000 + a público con costo null', PAID, { visibility: 'publico', entryFee: null }, { entryFee: null, transferAlias: null }, []],
    ['5000 + a público con alias null', PAID, { visibility: 'publico', transferAlias: null }, { entryFee: null, transferAlias: null }, []],
    ['público + costo y alias (d5)', PUBLIC, { entryFee: 1000, transferAlias: 'a.b.c.d' }, null, [err('costoInscripcion', PRIVATE_ONLY_MESSAGE), err('aliasTransferencia', PRIVATE_ONLY_MESSAGE)]],
    ['público + solo alias', PUBLIC, { transferAlias: 'a.b.c.d' }, null, [err('aliasTransferencia', PRIVATE_ONLY_MESSAGE)]],
    ['público + nulls', PUBLIC, { entryFee: null, transferAlias: null }, { entryFee: null, transferAlias: null }, []],
    ['público + a privado con costo y alias', PUBLIC, { visibility: 'privado', entryFee: 1000, transferAlias: 'a.b.c.d' }, { entryFee: 1000, transferAlias: 'a.b.c.d' }, []],
    ['5000 + nada de inscripción', PAID, {}, { entryFee: 5000, transferAlias: 'torneo.sprody.mp' }, []],
  ] as const)('%s', (_name, current, body, expectedFinal, expectedErrors) => {
    const { final, errors } = patch(current, body as never);
    expect(errors).toEqual(expectedErrors);
    if (expectedFinal) expect(final).toMatchObject(expectedFinal);
  });
});

describe('fieldErrors de inscripción (formato)', () => {
  const now = new Date();
  it('valida rango y formato solo con valor', () => {
    expect(fieldErrors({ entryFee: null, transferAlias: null }, now)).toEqual([]);
    expect(fieldErrors({ entryFee: 1, transferAlias: '1'.repeat(22) }, now)).toEqual([]);
    expect(fieldErrors({ entryFee: 0, transferAlias: 'abc' }, now).map((e) => e.field)).toEqual([
      'costoInscripcion',
      'aliasTransferencia',
    ]);
    expect(fieldErrors({ entryFee: 1.5 }, now).map((e) => e.field)).toEqual(['costoInscripcion']);
  });
});
