import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import { ROLES_KEY } from '../auth/roles.decorator.js';
import { IS_PUBLIC_KEY } from '../auth/public.decorator.js';
import { type AuthRequest } from '../auth/auth-request.js';
import { ListScoringTemplates } from '../application/catalog/list-scoring-templates.js';
import { ListSports } from '../application/catalog/list-sports.js';
import { ScoringTemplate } from '../domain/scoring-template/scoringTemplate.js';
import { Sport } from '../domain/sport/sport.js';
import { ConnectionManager } from '../infrastructure/database/connectionManager.js';
import { CatalogoModule } from './catalogo.module.js';
import { DeportesController } from './deportes.controller.js';
import { ListScoringTemplatesQueryDto } from './dto/list-scoring-templates.query.dto.js';
import { PlantillasController } from './plantillas.controller.js';

const ME = '11111111-1111-4111-8111-111111111111';
const SPORT = '55555555-5555-4555-8555-555555555555';
const TPL = '66666666-6666-4666-8666-666666666666';

describe('DeportesController', () => {
  it('es pública, 60/min y cachea public 5 min', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, DeportesController)).toBe(true);
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', DeportesController)).toBe(60);
    const headers = Reflect.getMetadata('__headers__', DeportesController.prototype.listar);
    expect(headers).toEqual([{ name: 'Cache-Control', value: 'public, max-age=300' }]);
  });

  it('responde los deportes con el presenter', async () => {
    const execute = vi.fn().mockResolvedValue([new Sport(SPORT as never, 'Fútbol', 'goles', true)]);
    const body = await new DeportesController({ execute } as never).listar();
    expect(body).toEqual([{ id: SPORT, nombre: 'Fútbol', tipoMarcador: 'goles' }]);
  });
});

describe('PlantillasController', () => {
  it('exige ADMIN (SADMIN pasa por el guard), 60/min y no se reusa entre sesiones', () => {
    const handler = PlantillasController.prototype.listar;
    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
    expect(Reflect.getMetadata('THROTTLER:LIMITdefault', handler)).toBe(60);
    expect(Reflect.getMetadata('__headers__', handler)).toEqual([
      { name: 'Vary', value: 'Origin, Authorization, Cookie' },
      { name: 'Cache-Control', value: 'private, no-cache' },
    ]);
  });

  it('delega con el actor y el filtro', async () => {
    const execute = vi.fn().mockResolvedValue([
      {
        template: new ScoringTemplate(TPL as never, SPORT as never, null, 'Clásica', null, true),
        rules: { exact: 3, winner: 1 },
      },
    ]);
    const controller = new PlantillasController({ execute } as never);
    const request = { auth: { user: { id: ME }, roles: ['ADMIN'] } } as unknown as AuthRequest;
    const body = await controller.listar({ deporteId: SPORT }, request);
    expect(execute).toHaveBeenCalledWith({ userId: ME, roles: ['ADMIN'] }, { sportId: SPORT });
    expect(body).toEqual([
      {
        id: TPL, deporteId: SPORT, nombre: 'Clásica', descripcion: null, tipo: 'sistema',
        organizadorId: null, reglas: { resultadoExacto: 3, aciertoGanador: 1 },
      },
    ]);
  });
});

describe('ListScoringTemplatesQueryDto', () => {
  const errors = async (plain: object) =>
    (
      await validate(plainToInstance(ListScoringTemplatesQueryDto, plain), {
        whitelist: true,
        forbidNonWhitelisted: true,
      })
    ).map((e) => e.property);

  it('deporteId opcional; si viene, UUID; rechaza params extra', async () => {
    expect(await errors({})).toEqual([]);
    expect(await errors({ deporteId: SPORT })).toEqual([]);
    expect(await errors({ deporteId: 'futbol' })).toEqual(['deporteId']);
    expect(await errors({ organizadorId: ME })).toEqual(['organizadorId']);
  });
});

describe('CatalogoModule', () => {
  it('resuelve la inyección de dependencias de controllers y casos de uso', async () => {
    const module = await Test.createTestingModule({ imports: [CatalogoModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ query: async () => ({ rows: [] }) })
      .compile();
    expect(module.get(DeportesController)).toBeInstanceOf(DeportesController);
    expect(module.get(PlantillasController)).toBeInstanceOf(PlantillasController);
    expect(module.get(ListSports)).toBeInstanceOf(ListSports);
    expect(module.get(ListScoringTemplates)).toBeInstanceOf(ListScoringTemplates);
  });
});
