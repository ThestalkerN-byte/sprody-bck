import { Module } from '@nestjs/common';
import { GenerateInvitationLink } from '../application/tournaments/generate-invitation-link.js';
import { ResolveInvitationLink } from '../application/tournaments/resolve-invitation-link.js';
import { JoinTournament } from '../application/tournaments/join-tournament.js';
import { ListJoinRequests } from '../application/tournaments/list-join-requests.js';
import { ResolveJoinRequest } from '../application/tournaments/resolve-join-request.js';
import { TokenIssuer } from '../domain/auth/token-issuer.js';
import { AuthModule } from '../auth/auth.module.js';
import { Clock, SystemClock } from '../domain/auth/clock.js';
import { JoinRequestRepository } from '../domain/tournament-join-request/join-request.repository.js';
import { TournamentParticipantRepository } from '../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentRepository } from '../domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from '../domain/tournament-join-request/tournament-supervisor.repository.js';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { PgJoinRequestRepository } from '../infrastructure/persistence/pg-join-request.repository.js';
import { PgTournamentParticipantRepository } from '../infrastructure/persistence/pg-tournament-participant.repository.js';
import { PgTournamentRepository } from '../infrastructure/persistence/pg-tournament.repository.js';
import { PgTournamentSupervisorRepository } from '../infrastructure/persistence/pg-tournament-supervisor.repository.js';
import { TorneosController } from './torneos.controller.js';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [TorneosController],
  providers: [
    { provide: Clock, useFactory: () => new SystemClock() },
    { provide: TournamentRepository, useClass: PgTournamentRepository },
    { provide: TournamentParticipantRepository, useClass: PgTournamentParticipantRepository },
    { provide: TournamentSupervisorRepository, useClass: PgTournamentSupervisorRepository },
    { provide: JoinRequestRepository, useClass: PgJoinRequestRepository },
    {
      provide: JoinTournament,
      useFactory: (
        t: TournamentRepository,
        p: TournamentParticipantRepository,
        r: JoinRequestRepository,
        c: Clock,
      ) => new JoinTournament(t, p, r, c),
      inject: [TournamentRepository, TournamentParticipantRepository, JoinRequestRepository, Clock],
    },
    {
      provide: ListJoinRequests,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        r: JoinRequestRepository,
      ) => new ListJoinRequests(t, s, r),
      inject: [TournamentRepository, TournamentSupervisorRepository, JoinRequestRepository],
    },
    {
      provide: ResolveJoinRequest,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        r: JoinRequestRepository,
        c: Clock,
      ) => new ResolveJoinRequest(t, s, r, c),
      inject: [TournamentRepository, TournamentSupervisorRepository, JoinRequestRepository, Clock],
    },
    {
      provide: GenerateInvitationLink,
      useFactory: (t: TournamentRepository, k: TokenIssuer) => new GenerateInvitationLink(t, k),
      inject: [TournamentRepository, TokenIssuer],
    },
    {
      provide: ResolveInvitationLink,
      useFactory: (t: TournamentRepository) => new ResolveInvitationLink(t),
      inject: [TournamentRepository],
    },
  ],
})
export class TorneosModule {}
