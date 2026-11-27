import { describe, expect, it } from 'vitest';
import { Tournament } from '../domain/tournament/tournament.js';
import { toPublicTournament } from './tournament.presenter.js';

describe('toPublicTournament', () => {
  it('serializa en camelCase español y no filtra el token de invitación', () => {
    const tournament = new Tournament(
      '3f8c1c1e-6a52-4d0e-9c0b-1f2a3b4c5d6e',
      '11111111-1111-4111-8111-111111111111',
      '55555555-5555-4555-8555-555555555555',
      null,
      'Copa',
      3,
      'liga',
      'privado',
      'Rosario',
      null,
      new Date('2027-01-01T00:00:00.000Z'),
      'puntos_aciertos_fecha',
      2,
      'secreto',
    );

    const result = toPublicTournament(tournament);

    expect(result).toEqual({
      id: tournament.id,
      organizadorId: tournament.organizerId,
      deporteId: tournament.sportId,
      plantillaId: null,
      nombre: 'Copa',
      descripcion: null,
      cantidadRondas: 3,
      formato: 'liga',
      visibilidad: 'privado',
      ciudad: 'Rosario',
      complejo: null,
      fechaLimitePronosticos: '2027-01-01T00:00:00.000Z',
      criterioDesempate: 'puntos_aciertos_fecha',
      puestosConPremio: 2,
      estado: 'activo',
      costoInscripcion: null,
      aliasTransferencia: null,
    });
    expect(JSON.stringify(result)).not.toContain('secreto');
  });

  it('incluye costo y alias de inscripción', () => {
    const tournament = new Tournament(
      '3f8c1c1e-6a52-4d0e-9c0b-1f2a3b4c5d6e',
      '11111111-1111-4111-8111-111111111111',
      '55555555-5555-4555-8555-555555555555',
      null, 'Copa', 3, 'liga', 'privado', null, null, null, 'puntos_aciertos_fecha', 0, null, null,
      'activo', 5000, 'torneo.sprody.mp',
    );
    expect(toPublicTournament(tournament)).toMatchObject({
      costoInscripcion: 5000,
      aliasTransferencia: 'torneo.sprody.mp',
    });
  });
});
