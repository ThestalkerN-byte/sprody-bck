import { NotImplementedException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ROLES_KEY } from '../auth/roles.decorator.js';
import { TorneosController } from './torneos.controller.js';

const ID = '3f8c1c1e-6a52-4d0e-9c0b-1f2a3b4c5d6e';
const controller = new TorneosController();

describe('TorneosController', () => {
  const casos: [string, () => unknown][] = [
    ['crear', () => controller.crear()],
    ['gestionar', () => controller.gestionar(ID)],
    ['unirse', () => controller.unirse(ID)],
  ];

  it.each(casos)('%s responde 501', (_nombre, llamar) => {
    expect(llamar).toThrow(NotImplementedException);
    expect(llamar).toThrow('Todavía no implementado');
  });

  it.each([
    ['crear', ['ADMIN']],
    ['gestionar', ['ADMIN']],
    ['unirse', ['JUGADOR']],
  ] as const)('%s exige %j (SADMIN pasa siempre por el guard)', (handler, esperado) => {
    const roles = Reflect.getMetadata(ROLES_KEY, TorneosController.prototype[handler]);
    expect(roles).toEqual(esperado);
  });

  it.each(['crear', 'gestionar'] as const)('%s no admite SUPERVISOR', (handler) => {
    const roles = Reflect.getMetadata(ROLES_KEY, TorneosController.prototype[handler]);
    expect(roles).not.toContain('SUPERVISOR');
  });
});
