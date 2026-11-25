import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { ListTournaments } from '../application/tournaments/list-tournaments.js';
import { ListStandings } from '../application/tournaments/list-standings.js';
import { StandingRepository } from '../domain/standing/standing.repository.js';
import { PgStandingRepository } from '../infrastructure/persistence/pg-standing.repository.js';
import { CreateTournament } from '../application/tournaments/create-tournament.js';
import { UpdateTournament } from '../application/tournaments/update-tournament.js';
import { GenerateInvitationLink } from '../application/tournaments/generate-invitation-link.js';
import { ResolveInvitationLink } from '../application/tournaments/resolve-invitation-link.js';
import { JoinTournament } from '../application/tournaments/join-tournament.js';
import { ListJoinRequests } from '../application/tournaments/list-join-requests.js';
import { AssignSupervisor } from '../application/tournaments/assign-supervisor.js';
import { RemoveSupervisor } from '../application/tournaments/remove-supervisor.js';
import { ListSupervisors } from '../application/tournaments/list-supervisors.js';
import { ResolveJoinRequest } from '../application/tournaments/resolve-join-request.js';
import { TokenIssuer } from '../domain/auth/token-issuer.js';
import { AuthModule } from '../auth/auth.module.js';
import { Clock, SystemClock } from '../domain/auth/clock.js';
import { UserRepository } from '../domain/auth/user.repository.js';
import { JoinRequestRepository } from '../domain/tournament-join-request/join-request.repository.js';
import { TournamentParticipantRepository } from '../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentCatalog } from '../domain/tournament-join-request/tournament.catalog.js';
import { TournamentRepository } from '../domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from '../domain/tournament-join-request/tournament-supervisor.repository.js';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { PgUserRepository } from '../infrastructure/persistence/pg-user.repository.js';
import { PgJoinRequestRepository } from '../infrastructure/persistence/pg-join-request.repository.js';
import { PgTournamentParticipantRepository } from '../infrastructure/persistence/pg-tournament-participant.repository.js';
import { PgTournamentCatalog } from '../infrastructure/persistence/pg-tournament-catalog.repository.js';
import { PgTournamentRepository } from '../infrastructure/persistence/pg-tournament.repository.js';
import { PgTournamentSupervisorRepository } from '../infrastructure/persistence/pg-tournament-supervisor.repository.js';
import { TorneosController } from './torneos.controller.js';
import { PartidosController } from './partidos.controller.js';
import { FixtureRepository } from '../domain/match/fixture.repository.js';
import { PgFixtureRepository } from '../infrastructure/persistence/pg-fixture.repository.js';
import { AddTournamentTeam } from '../application/tournaments/add-tournament-team.js';
import { ListTournamentTeams } from '../application/tournaments/list-tournament-teams.js';
import { CreateMatch } from '../application/tournaments/create-match.js';
import { UpdateMatch } from '../application/tournaments/update-match.js';
import { ListMatches } from '../application/tournaments/list-matches.js';

@Module({
  // El ThrottlerGuard no es global: se aplica con @UseGuards en las rutas públicas y en las escrituras de fixture/pronósticos.
  imports: [
    DatabaseModule,
    AuthModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
  ],
  controllers: [TorneosController, PartidosController],
  providers: [
    { provide: Clock, useFactory: () => new SystemClock() },
    { provide: TournamentRepository, useClass: PgTournamentRepository },
    { provide: TournamentCatalog, useClass: PgTournamentCatalog },
    { provide: StandingRepository, useClass: PgStandingRepository },
    { provide: FixtureRepository, useClass: PgFixtureRepository },
    {
      provide: AddTournamentTeam,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        f: FixtureRepository,
      ) => new AddTournamentTeam(t, s, f),
      inject: [TournamentRepository, TournamentSupervisorRepository, FixtureRepository],
    },
    {
      provide: CreateMatch,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        f: FixtureRepository,
      ) => new CreateMatch(t, s, f),
      inject: [TournamentRepository, TournamentSupervisorRepository, FixtureRepository],
    },
    {
      provide: UpdateMatch,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        f: FixtureRepository,
      ) => new UpdateMatch(t, s, f),
      inject: [TournamentRepository, TournamentSupervisorRepository, FixtureRepository],
    },
    {
      provide: ListTournamentTeams,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        p: TournamentParticipantRepository,
        f: FixtureRepository,
      ) => new ListTournamentTeams(t, s, p, f),
      inject: [
        TournamentRepository,
        TournamentSupervisorRepository,
        TournamentParticipantRepository,
        FixtureRepository,
      ],
    },
    {
      provide: ListMatches,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        p: TournamentParticipantRepository,
        f: FixtureRepository,
      ) => new ListMatches(t, s, p, f),
      inject: [
        TournamentRepository,
        TournamentSupervisorRepository,
        TournamentParticipantRepository,
        FixtureRepository,
      ],
    },
    {
      provide: ListStandings,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        p: TournamentParticipantRepository,
        r: StandingRepository,
      ) => new ListStandings(t, s, p, r),
      inject: [
        TournamentRepository,
        TournamentSupervisorRepository,
        TournamentParticipantRepository,
        StandingRepository,
      ],
    },
    {
      provide: TournamentParticipantRepository,
      useClass: PgTournamentParticipantRepository,
    },
    {
      provide: TournamentSupervisorRepository,
      useClass: PgTournamentSupervisorRepository,
    },
    { provide: UserRepository, useClass: PgUserRepository },
    { provide: JoinRequestRepository, useClass: PgJoinRequestRepository },
    {
      provide: JoinTournament,
      useFactory: (
        t: TournamentRepository,
        p: TournamentParticipantRepository,
        r: JoinRequestRepository,
        c: Clock,
      ) => new JoinTournament(t, p, r, c),
      inject: [
        TournamentRepository,
        TournamentParticipantRepository,
        JoinRequestRepository,
        Clock,
      ],
    },
    {
      provide: ListJoinRequests,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        r: JoinRequestRepository,
      ) => new ListJoinRequests(t, s, r),
      inject: [
        TournamentRepository,
        TournamentSupervisorRepository,
        JoinRequestRepository,
      ],
    },
    {
      provide: ResolveJoinRequest,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        r: JoinRequestRepository,
        c: Clock,
      ) => new ResolveJoinRequest(t, s, r, c),
      inject: [
        TournamentRepository,
        TournamentSupervisorRepository,
        JoinRequestRepository,
        Clock,
      ],
    },
    {
      provide: GenerateInvitationLink,
      useFactory: (t: TournamentRepository, k: TokenIssuer) =>
        new GenerateInvitationLink(t, k),
      inject: [TournamentRepository, TokenIssuer],
    },
    {
      provide: CreateTournament,
      useFactory: (t: TournamentRepository, k: TournamentCatalog, c: Clock) =>
        new CreateTournament(t, k, c),
      inject: [TournamentRepository, TournamentCatalog, Clock],
    },
    {
      provide: UpdateTournament,
      useFactory: (t: TournamentRepository, k: TournamentCatalog, c: Clock) =>
        new UpdateTournament(t, k, c),
      inject: [TournamentRepository, TournamentCatalog, Clock],
    },
    {
      provide: AssignSupervisor,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
        u: UserRepository,
        c: Clock,
      ) => new AssignSupervisor(t, s, u, c),
      inject: [
        TournamentRepository,
        TournamentSupervisorRepository,
        UserRepository,
        Clock,
      ],
    },
    {
      provide: RemoveSupervisor,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
      ) => new RemoveSupervisor(t, s),
      inject: [TournamentRepository, TournamentSupervisorRepository],
    },
    {
      provide: ListSupervisors,
      useFactory: (
        t: TournamentRepository,
        s: TournamentSupervisorRepository,
      ) => new ListSupervisors(t, s),
      inject: [TournamentRepository, TournamentSupervisorRepository],
    },
    {
      provide: ListTournaments,
      useFactory: (t: TournamentRepository) => new ListTournaments(t),
      inject: [TournamentRepository],
    },
    {
      provide: ResolveInvitationLink,
      useFactory: (t: TournamentRepository) => new ResolveInvitationLink(t),
      inject: [TournamentRepository],
    },
  ],
})
export class TorneosModule {}
