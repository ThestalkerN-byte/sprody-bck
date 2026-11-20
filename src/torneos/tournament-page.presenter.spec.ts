import { describe, expect, it } from 'vitest';
import { Tournament } from '../domain/tournament/tournament.js';
import { totalPages } from '../domain/shared/pagination.js';
import { toTournamentPage } from './tournament-page.presenter.js';

const t = new Tournament(
  'a' as never, 'b' as never, 'c' as never, null, 'Copa', 3, 'liga', 'privado',
  null, null, null, 'puntos_aciertos_fecha', 0, 'secreto', 'desc',
);

describe('toTournamentPage', () => {
  it('arma data + meta y no expone el token', () => {
    const result = toTournamentPage({
      items: [{ tournament: t, sportName: 'Fútbol', participantCount: 4 }],
      total: 13, page: 1, limit: 12,
    });
    expect(result.meta).toEqual({ page: 1, limit: 12, total: 13, totalPages: 2 });
    expect(result.data[0]).toMatchObject({ nombre: 'Copa', descripcion: 'desc', deporteNombre: 'Fútbol', cantidadParticipantes: 4 });
    expect(JSON.stringify(result)).not.toContain('secreto');
  });

  it('totalPages es 0 sin resultados', () => {
    expect(totalPages(0, 12)).toBe(0);
    expect(totalPages(12, 12)).toBe(1);
  });
});
