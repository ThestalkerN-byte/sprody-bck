import { describe, expect, it } from 'vitest';
import { totalPages } from '../domain/shared/pagination.js';
import { type TournamentCard } from '../domain/tournament/tournament-search.js';
import { toTournamentPage } from './tournament-page.presenter.js';

const card: TournamentCard = {
  id: 'a' as never,
  organizerId: 'b' as never,
  sportId: 'c' as never,
  templateId: null,
  templateIsCustom: false,
  name: 'Copa',
  description: 'desc',
  roundCount: 3,
  format: 'liga',
  visibility: 'privado',
  city: 'Rosario',
  venue: 'Club',
  predictionDeadline: new Date('2027-01-01T00:00:00.000Z'),
  tieBreakCriterion: 'puntos_aciertos_fecha',
  prizePlaces: 0,
  status: 'activo',
  sportName: 'Fútbol',
  participantCount: 4,
  viewerIsMember: true,
};

describe('toTournamentPage', () => {
  it('arma data + meta con la tarjeta completa', () => {
    const result = toTournamentPage({ items: [{ kind: 'full', card }], total: 13, page: 1, limit: 12 });
    expect(result.meta).toEqual({ page: 1, limit: 12, total: 13, totalPages: 2 });
    expect(result.data[0]).toEqual({
      id: 'a',
      organizadorId: 'b',
      deporteId: 'c',
      plantillaId: null,
      nombre: 'Copa',
      descripcion: 'desc',
      cantidadRondas: 3,
      formato: 'liga',
      visibilidad: 'privado',
      ciudad: 'Rosario',
      complejo: 'Club',
      fechaLimitePronosticos: '2027-01-01T00:00:00.000Z',
      criterioDesempate: 'puntos_aciertos_fecha',
      puestosConPremio: 0,
      estado: 'activo',
      deporteNombre: 'Fútbol',
      cantidadParticipantes: 4,
    });
  });

  it('la tarjeta reducida solo tiene id, nombre, deporte, visibilidad y participantes', () => {
    const result = toTournamentPage({
      items: [
        {
          kind: 'restricted',
          card: {
            id: card.id,
            name: card.name,
            sportId: card.sportId,
            sportName: card.sportName,
            visibility: card.visibility,
            participantCount: card.participantCount,
          },
        },
      ],
      total: 1,
      page: 1,
      limit: 12,
    });
    expect(result.data[0]).toEqual({
      id: 'a',
      nombre: 'Copa',
      deporteId: 'c',
      deporteNombre: 'Fútbol',
      visibilidad: 'privado',
      cantidadParticipantes: 4,
    });
  });

  it('totalPages es 0 sin resultados', () => {
    expect(totalPages(0, 12)).toBe(0);
    expect(totalPages(12, 12)).toBe(1);
  });
});
