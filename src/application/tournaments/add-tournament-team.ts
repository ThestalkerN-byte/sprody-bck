import { type UUID } from 'crypto';
import { type TeamRef } from '../../domain/match/fixture.js';
import { FixtureRepository } from '../../domain/match/fixture.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { throwIfErrors } from '../auth/validation.js';
import { TournamentFinishedError, TournamentNotFoundError } from './errors.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

export const MAX_TEAM_NAME = 120;

/** Suma un equipo al torneo. Solo SADMIN, organizador o supervisor del torneo. */
export class AddTournamentTeam {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly fixture: FixtureRepository,
  ) {}

  async execute(actor: TournamentActor, tournamentId: UUID, rawName: string): Promise<TeamRef> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    if (tournament.isFinished) throw new TournamentFinishedError();

    const name = rawName.trim();
    if (!name) throwIfErrors([{ field: 'nombre', message: 'Es obligatorio' }]);
    if (name.length > MAX_TEAM_NAME) {
      throwIfErrors([{ field: 'nombre', message: `Supera el máximo de ${MAX_TEAM_NAME} caracteres` }]);
    }
    return this.fixture.addTeam(tournament.id, name);
  }
}
