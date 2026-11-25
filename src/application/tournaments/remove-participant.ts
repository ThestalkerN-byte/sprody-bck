import { type UUID } from 'crypto';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import {
  CannotRemoveOrganizerError,
  ParticipantNotFoundError,
  TournamentFinishedError,
  TournamentNotFoundError,
} from './errors.js';
import { assertIsOrganizer, type TournamentActor } from './tournament-access.js';

/**
 * Baja de un participante por el organizador o SADMIN (un supervisor no alcanza: cambia el
 * ranking y los premios). Al organizador no se lo da de baja. Sus pronósticos se conservan y,
 * si vuelve a entrar, recupera sus puntos. Los puestos de los demás se recalculan.
 */
export class RemoveParticipant {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly participants: TournamentParticipantRepository,
  ) {}

  async execute(actor: TournamentActor, tournamentId: UUID, userId: UUID): Promise<void> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    assertIsOrganizer(actor, tournament);
    if (tournament.organizerId === userId) throw new CannotRemoveOrganizerError();
    if (tournament.isFinished) throw new TournamentFinishedError();
    const removed = await this.participants.remove(tournamentId, userId, {
      onlyBeforeFirstPlayedMatch: false,
    });
    if (!removed) throw new ParticipantNotFoundError();
  }
}

/**
 * Abandono del torneo por el propio jugador: solo antes del primer partido jugado (para que nadie
 * se vaya al ver que va perdiendo). El organizador no puede abandonar su torneo.
 */
export class LeaveTournament {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly participants: TournamentParticipantRepository,
  ) {}

  async execute(actor: TournamentActor, tournamentId: UUID): Promise<void> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    if (tournament.organizerId === actor.userId) {
      throw new CannotRemoveOrganizerError('El organizador no puede abandonar su propio torneo');
    }
    if (tournament.isFinished) throw new TournamentFinishedError();
    const removed = await this.participants.remove(tournamentId, actor.userId, {
      onlyBeforeFirstPlayedMatch: true,
    });
    if (!removed) throw new ParticipantNotFoundError();
  }
}
