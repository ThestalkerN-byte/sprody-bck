import { type UUID } from 'crypto';
import { type DeletableMatchSnapshot } from '../../domain/match/fixture.js';
import { FixtureRepository } from '../../domain/match/fixture.repository.js';
import { MatchDeletionAudit } from '../../domain/match/match-deletion-audit.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import {
  MatchHasPredictionsError,
  MatchNotEditableError,
  MatchNotFoundError,
  PLAYED_MATCH_DELETE_MESSAGE,
  TournamentFinishedError,
  TournamentNotFoundError,
} from './errors.js';
import { assertCanManage, type TournamentActor } from './tournament-access.js';

/**
 * Se borra un partido pendiente. Uno jugado nunca (no hay forma de "despuntuar"). Si tiene
 * pronósticos, solo con la confirmación explícita del gestor (`deletePredictions`): sin ella,
 * el 409 trae la cantidad para que el front pregunte de nuevo.
 */
export function assertMatchDeletable(
  snapshot: DeletableMatchSnapshot | null,
  deletePredictions: boolean,
): void {
  if (!snapshot) throw new MatchNotFoundError();
  if (snapshot.status === 'jugado') {
    throw new MatchNotEditableError(PLAYED_MATCH_DELETE_MESSAGE, 'partido_jugado');
  }
  if (snapshot.predictions > 0 && !deletePredictions) {
    throw new MatchHasPredictionsError(snapshot.predictions);
  }
}

/**
 * Elimina un partido del fixture. Solo SADMIN, organizador o supervisor de ese torneo. El permiso
 * se chequea antes que el estado: quien no gestiona recibe 403 sin enterarse de nada más.
 * La ronda no se borra aunque quede vacía. Cada baja exitosa queda en la auditoría.
 */
export class DeleteMatch {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly supervisors: TournamentSupervisorRepository,
    private readonly fixture: FixtureRepository,
    private readonly audit: MatchDeletionAudit,
  ) {}

  async execute(
    actor: TournamentActor,
    tournamentId: UUID,
    matchId: UUID,
    deletePredictions: boolean,
  ): Promise<void> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    await assertCanManage(actor, tournament, this.supervisors);
    // Pre-chequeo barato; el definitivo lo hace lockTournament dentro de la transacción.
    if (tournament.isFinished) throw new TournamentFinishedError();

    const summary = await this.fixture.deleteMatch(
      { tournamentId: tournament.id, matchId, deletePredictions },
      (snapshot) => assertMatchDeletable(snapshot, deletePredictions),
    );

    // Ya commiteado: la auditoría es best effort y no revierte la baja.
    try {
      this.audit.record({
        tournamentId: tournament.id,
        matchId: summary.match.id,
        round: summary.match.round,
        homeTeamId: summary.match.home.id,
        awayTeamId: summary.match.away.id,
        status: summary.match.status,
        date: summary.match.date,
        deletedPredictions: summary.deletedPredictions,
        updatedStandings: summary.updatedStandings,
        actorId: actor.userId,
        at: new Date(),
      });
    } catch {
      // Un fallo del log no debe convertir en 500 una baja que ya se hizo.
    }
  }
}
