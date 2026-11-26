import { Module } from '@nestjs/common';
import { SearchUsers } from '../application/users/search-users.js';
import { UpdateUserProfile } from '../application/users/update-user-profile.js';
import { UpdateUserRoles } from '../application/users/update-user-roles.js';
import { Clock, SystemClock } from '../domain/auth/clock.js';
import { GeoRepository } from '../domain/auth/geo.repository.js';
import { RoleRepository } from '../domain/auth/role.repository.js';
import { UserRepository } from '../domain/auth/user.repository.js';
import { UserSearchRepository } from '../domain/abstract/users/user-search.js';
import { UserSearchAudit } from '../domain/abstract/users/user-search-audit.js';
import { LogUserSearchAudit } from '../infrastructure/logging/log-user-search.audit.js';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { PgRoleRepository } from '../infrastructure/persistence/pg-role.repository.js';
import { PgUserRepository } from '../infrastructure/persistence/pg-user.repository.js';
import { PgUserSearchRepository } from '../infrastructure/persistence/pg-user-search.repository.js';
import { UsuariosController } from './usuarios.controller.js';

@Module({
  imports: [DatabaseModule, GeoModule],
  controllers: [UsuariosController],
  providers: [
    { provide: UserRepository, useClass: PgUserRepository },
    { provide: RoleRepository, useClass: PgRoleRepository },
    { provide: UserSearchRepository, useClass: PgUserSearchRepository },
    { provide: UserSearchAudit, useClass: LogUserSearchAudit },
    {
      provide: SearchUsers,
      useFactory: (s: UserSearchRepository, a: UserSearchAudit) => new SearchUsers(s, a),
      inject: [UserSearchRepository, UserSearchAudit],
    },
    {
      provide: UpdateUserRoles,
      useFactory: (u: UserRepository, r: RoleRepository) => new UpdateUserRoles(u, r),
      inject: [UserRepository, RoleRepository],
    },
    { provide: Clock, useFactory: () => new SystemClock() },
    {
      provide: UpdateUserProfile,
      useFactory: (u: UserRepository, r: RoleRepository, g: GeoRepository, c: Clock) =>
        new UpdateUserProfile(u, r, g, c),
      inject: [UserRepository, RoleRepository, GeoRepository, Clock],
    },
  ],
})
export class UsuariosModule {}
