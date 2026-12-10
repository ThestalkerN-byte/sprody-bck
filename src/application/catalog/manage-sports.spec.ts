import { describe, expect, it, vi } from 'vitest';
import type { UUID } from 'crypto';
import { Sport } from '../../domain/sport/sport.js';
import { SportMarkerLockedError, SportNotFoundError } from './errors.js';
import { CreateSport, DeactivateSport, ListAllSports, UpdateSport } from './manage-sports.js';

const ID = '55555555-5555-4555-8555-555555555555' as UUID;
const futbol = new Sport(ID, 'Fútbol', 'goles', true);

function repo(overrides: Record<string, unknown> = {}) {
  return {
    listActive: vi.fn(),
    listAll: vi.fn().mockResolvedValue([futbol]),
    findById: vi.fn().mockResolvedValue(futbol),
    create: vi.fn().mockResolvedValue(futbol),
    update: vi.fn().mockResolvedValue(futbol),
    isUsedByTournaments: vi.fn().mockResolvedValue(false),
    ...overrides,
  } as never as ConstructorParameters<typeof UpdateSport>[0] & Record<string, ReturnType<typeof vi.fn>>;
}

describe('ABM de deportes', () => {
  it('lista todos', async () => {
    expect(await new ListAllSports(repo()).execute()).toEqual([futbol]);
  });

  it('crea', async () => {
    const r = repo();
    await new CreateSport(r).execute({ name: 'Fútbol', markerType: 'goles' });
    expect(r.create).toHaveBeenCalledWith({ name: 'Fútbol', markerType: 'goles' });
  });

  it('edita: 404 si no existe', async () => {
    const r = repo({ findById: vi.fn().mockResolvedValue(null) });
    await expect(new UpdateSport(r).execute(ID, { name: 'x' })).rejects.toBeInstanceOf(SportNotFoundError);
  });

  it('edita: no cambia el marcador si lo usan torneos', async () => {
    const r = repo({ isUsedByTournaments: vi.fn().mockResolvedValue(true) });
    await expect(new UpdateSport(r).execute(ID, { markerType: 'sets' })).rejects.toBeInstanceOf(
      SportMarkerLockedError,
    );
    expect(r.update).not.toHaveBeenCalled();
  });

  it('edita: reenviar el mismo marcador no consulta torneos', async () => {
    const r = repo();
    await new UpdateSport(r).execute(ID, { markerType: 'goles', name: 'Futbol 11' });
    expect(r.isUsedByTournaments).not.toHaveBeenCalled();
    expect(r.update).toHaveBeenCalledWith(ID, { markerType: 'goles', name: 'Futbol 11' });
  });

  it('baja lógica', async () => {
    const r = repo();
    await new DeactivateSport(r).execute(ID);
    expect(r.update).toHaveBeenCalledWith(ID, { active: false });
  });

  it('baja: 404 si no existe', async () => {
    const r = repo({ update: vi.fn().mockResolvedValue(null) });
    await expect(new DeactivateSport(r).execute(ID)).rejects.toBeInstanceOf(SportNotFoundError);
  });
});
