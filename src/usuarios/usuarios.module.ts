import { Module } from '@nestjs/common';
import { UpdateUserRoles } from '../application/users/update-user-roles.js';
import { RoleRepository } from '../domain/auth/role.repository.js';
import { UserRepository } from '../domain/auth/user.repository.js';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { PgRoleRepository } from '../infrastructure/persistence/pg-role.repository.js';
import { PgUserRepository } from '../infrastructure/persistence/pg-user.repository.js';
import { UsuariosController } from './usuarios.controller.js';

@Module({
  imports: [DatabaseModule],
  controllers: [UsuariosController],
  providers: [
    { provide: UserRepository, useClass: PgUserRepository },
    { provide: RoleRepository, useClass: PgRoleRepository },
    {
      provide: UpdateUserRoles,
      useFactory: (u: UserRepository, r: RoleRepository) => new UpdateUserRoles(u, r),
      inject: [UserRepository, RoleRepository],
    },
  ],
})
export class UsuariosModule {}
