import { type UUID } from 'crypto';
import { ScoringTemplate } from '../domain/scoring-template/scoringTemplate.js';
import { Sport } from '../domain/sport/sport.js';
import { toPublicScoringTemplate } from './scoring-template.presenter.js';
import { toPublicSport } from './sport.presenter.js';

const SPORT = '55555555-5555-4555-8555-555555555555' as UUID;
const TPL = '66666666-6666-4666-8666-666666666666' as UUID;
const OWNER = '22222222-2222-4222-8222-222222222222' as UUID;

describe('presenters del catálogo', () => {
  it('deporte: campos exactos, sin activo ni timestamps', () => {
    expect(toPublicSport(new Sport(SPORT, 'Fútbol', 'goles', true))).toStrictEqual({
      id: SPORT,
      nombre: 'Fútbol',
      tipoMarcador: 'goles',
    });
  });

  it('plantilla del sistema: tipo sistema y organizadorId null', () => {
    const body = toPublicScoringTemplate({
      template: new ScoringTemplate(TPL, SPORT, null, 'Clásica', 'desc', true),
      rules: { exact: 3, winner: 1 },
    });
    expect(body).toStrictEqual({
      id: TPL,
      deporteId: SPORT,
      nombre: 'Clásica',
      descripcion: 'desc',
      tipo: 'sistema',
      organizadorId: null,
      reglas: { resultadoExacto: 3, aciertoGanador: 1 },
    });
  });

  it('plantilla personalizada: tipo personalizada con el id del dueño y nada más del dueño', () => {
    const body = toPublicScoringTemplate({
      template: new ScoringTemplate(TPL, SPORT, OWNER, 'Mía', null, true),
      rules: { exact: 0, winner: 0 },
    });
    expect(body).toMatchObject({ tipo: 'personalizada', organizadorId: OWNER, descripcion: null });
    expect(Object.keys(body).sort()).toEqual(
      ['deporteId', 'descripcion', 'id', 'nombre', 'organizadorId', 'reglas', 'tipo'],
    );
  });
});
