import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { CreateTournament } from '../application/tournaments/create-tournament.js';
import { UpdateTournament } from '../application/tournaments/update-tournament.js';
import { GenerateInvitationLink } from '../application/tournaments/generate-invitation-link.js';
import { ResolveInvitationLink } from '../application/tournaments/resolve-invitation-link.js';
import { JoinTournament } from '../application/tournaments/join-tournament.js';
import { ListJoinRequests } from '../application/tournaments/list-join-requests.js';
import { ResolveJoinRequest } from '../application/tournaments/resolve-join-request.js';
import { AssignSupervisor } from '../application/tournaments/assign-supervisor.js';
import { RemoveSupervisor } from '../application/tournaments/remove-supervisor.js';
import { ListSupervisors } from '../application/tournaments/list-supervisors.js';
import { ConnectionManager } from '../infrastructure/database/connectionManager.js';
import { TorneosController } from './torneos.controller.js';
import { TorneosModule } from './torneos.module.js';
import { PartidosController } from './partidos.controller.js';
import { AddTournamentTeam } from '../application/tournaments/add-tournament-team.js';
import { ListTournamentTeams } from '../application/tournaments/list-tournament-teams.js';
import { CreateMatch } from '../application/tournaments/create-match.js';
import { UpdateMatch } from '../application/tournaments/update-match.js';
import { RemoveTournamentTeam } from '../application/tournaments/remove-tournament-team.js';
import { DeleteMatch } from '../application/tournaments/delete-match.js';
import { MatchDeletionAudit } from '../domain/match/match-deletion-audit.js';
import { LogMatchDeletionAudit } from '../infrastructure/logging/log-match-deletion.audit.js';
import { ListMatches } from '../application/tournaments/list-matches.js';
import { UpsertPrediction } from '../application/tournaments/upsert-prediction.js';
import { UpsertPredictionsBulk } from '../application/tournaments/upsert-predictions-bulk.js';
import { ListMyPredictions } from '../application/tournaments/list-my-predictions.js';
import { RecordMatchResult } from '../application/tournaments/record-match-result.js';
import { JoinRequestListingRepository } from '../domain/tournament-join-request/join-request-listing.js';
import { PgJoinRequestListingRepository } from '../infrastructure/persistence/pg-join-request-listing.repository.js';

describe('TorneosModule', () => {
  it('resuelve la inyección de dependencias del controller y los casos de uso', async () => {
    const module = await Test.createTestingModule({ imports: [TorneosModule] })
      .overrideProvider(ConnectionManager)
      .useValue({ query: async () => ({ rows: [] }) })
      .compile();

    expect(module.get(TorneosController)).toBeInstanceOf(TorneosController);
    expect(module.get(JoinTournament)).toBeInstanceOf(JoinTournament);
    expect(module.get(ListJoinRequests)).toBeInstanceOf(ListJoinRequests);
    expect(module.get(JoinRequestListingRepository)).toBeInstanceOf(PgJoinRequestListingRepository);
    expect(module.get(ResolveJoinRequest)).toBeInstanceOf(ResolveJoinRequest);
    expect(module.get(GenerateInvitationLink)).toBeInstanceOf(
      GenerateInvitationLink,
    );
    expect(module.get(ResolveInvitationLink)).toBeInstanceOf(
      ResolveInvitationLink,
    );
    expect(module.get(CreateTournament)).toBeInstanceOf(CreateTournament);
    expect(module.get(UpdateTournament)).toBeInstanceOf(UpdateTournament);
    expect(module.get(AssignSupervisor)).toBeInstanceOf(AssignSupervisor);
    expect(module.get(RemoveSupervisor)).toBeInstanceOf(RemoveSupervisor);
    expect(module.get(ListSupervisors)).toBeInstanceOf(ListSupervisors);
    expect(module.get(PartidosController)).toBeInstanceOf(PartidosController);
    expect(module.get(AddTournamentTeam)).toBeInstanceOf(AddTournamentTeam);
    expect(module.get(ListTournamentTeams)).toBeInstanceOf(ListTournamentTeams);
    expect(module.get(CreateMatch)).toBeInstanceOf(CreateMatch);
    expect(module.get(UpdateMatch)).toBeInstanceOf(UpdateMatch);
    expect(module.get(DeleteMatch)).toBeInstanceOf(DeleteMatch);
    expect(module.get(RemoveTournamentTeam)).toBeInstanceOf(RemoveTournamentTeam);
    expect(module.get(MatchDeletionAudit)).toBeInstanceOf(LogMatchDeletionAudit);
    expect(module.get(ListMatches)).toBeInstanceOf(ListMatches);
    expect(module.get(UpsertPrediction)).toBeInstanceOf(UpsertPrediction);
    expect(module.get(UpsertPredictionsBulk)).toBeInstanceOf(UpsertPredictionsBulk);
    expect(module.get(ListMyPredictions)).toBeInstanceOf(ListMyPredictions);
    expect(module.get(RecordMatchResult)).toBeInstanceOf(RecordMatchResult);
  });
});
