import { type UUID } from 'crypto';
import { FixtureRepository } from '../../domain/match/fixture.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { TournamentFinishedError, TournamentNotFoundError } from './errors.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

/**
 * Quita un equipo del torneo. Solo SADMIN, organizador o supervisor del torneo. El permiso va
 * antes que el estado (404 torneo, 403 permiso, 409 estado). Si el equipo juega algún partido
 * del torneo responde 409: primero hay que eliminar o editar esos partidos.
 */
export class RemoveTournamentTeam {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly fixture: FixtureRepository,
  ) {}

  async execute(actor: TournamentActor, tournamentId: UUID, teamId: UUID): Promise<void> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    // Pre-chequeo barato; el definitivo lo hace lockTournament dentro de la transacción.
    if (tournament.isFinished) throw new TournamentFinishedError();
    await this.fixture.removeTeam(tournament.id, teamId);
  }
}
