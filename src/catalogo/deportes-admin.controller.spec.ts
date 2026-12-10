import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { ROLES_KEY } from '../auth/roles.decorator.js';
import { IS_PUBLIC_KEY } from '../auth/public.decorator.js';
import { Sport } from '../domain/sport/sport.js';
import { DeportesAdminController } from './deportes-admin.controller.js';
import { CreateSportDto, UpdateSportDto } from './dto/sport-input.dto.js';

const ID = '55555555-5555-4555-8555-555555555555';
const voley = new Sport(ID as never, 'Vóley', 'sets', true);

describe('DeportesAdminController', () => {
  it('exige ADMIN (SADMIN pasa) y no es pública', () => {
    expect(Reflect.getMetadata(ROLES_KEY, DeportesAdminController)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, DeportesAdminController)).toBeUndefined();
  });

  it('crea, edita, lista y da de baja con el presenter', async () => {
    const ok = () => vi.fn().mockResolvedValue(voley);
    const list = { execute: vi.fn().mockResolvedValue([voley]) };
    const create = { execute: ok() };
    const update = { execute: ok() };
    const del = { execute: vi.fn().mockResolvedValue(undefined) };
    const c = new DeportesAdminController(list as never, create as never, update as never, del as never);
    const out = { id: ID, nombre: 'Vóley', tipoMarcador: 'sets', activo: true };
    expect(await c.crear({ nombre: 'Vóley', tipoMarcador: 'sets' })).toEqual(out);
    expect(create.execute).toHaveBeenCalledWith({ name: 'Vóley', markerType: 'sets' });
    expect(await c.editar(ID, { activo: true })).toEqual(out);
    expect(update.execute).toHaveBeenCalledWith(ID, { name: undefined, markerType: undefined, active: true });
    expect(await c.listar()).toEqual([out]);
    await c.eliminar(ID);
    expect(del.execute).toHaveBeenCalledWith(ID);
  });
});

describe('DTOs de deportes', () => {
  it('valida el alta', async () => {
    const good = plainToInstance(CreateSportDto, { nombre: '  Vóley ', tipoMarcador: 'sets' });
    expect(await validate(good)).toHaveLength(0);
    expect(good.nombre).toBe('Vóley');
    const bad = plainToInstance(CreateSportDto, { nombre: '  ', tipoMarcador: 'tantos' });
    expect((await validate(bad)).map((e) => e.property).sort()).toEqual(['nombre', 'tipoMarcador']);
  });

  it('el PATCH es parcial', async () => {
    expect(await validate(plainToInstance(UpdateSportDto, {}))).toHaveLength(0);
    const bad = plainToInstance(UpdateSportDto, { activo: 'si', nombre: 'x'.repeat(81) });
    expect((await validate(bad)).map((e) => e.property).sort()).toEqual(['activo', 'nombre']);
  });
});
