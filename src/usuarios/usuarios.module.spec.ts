import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { SearchUsers } from '../application/users/search-users.js';
import { UpdateUserProfile } from '../application/users/update-user-profile.js';
import { UpdateUserRoles } from '../application/users/update-user-roles.js';
import { ConnectionManager } from '../infrastructure/database/connectionManager.js';
import { UsuariosController } from './usuarios.controller.js';
import { UsuariosModule } from './usuarios.module.js';

describe('UsuariosModule', () => {
  it('resuelve la inyección de dependencias del controller y el caso de uso', async () => {
    const module = await Test.createTestingModule({ imports: [UsuariosModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ query: async () => ({ rows: [] }) })
      .compile();

    expect(module.get(UsuariosController)).toBeInstanceOf(UsuariosController);
    expect(module.get(UpdateUserRoles)).toBeInstanceOf(UpdateUserRoles);
    expect(module.get(UpdateUserProfile)).toBeInstanceOf(UpdateUserProfile);
    expect(module.get(SearchUsers)).toBeInstanceOf(SearchUsers);
  });
});
