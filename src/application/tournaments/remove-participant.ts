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
 * ranking y los premios). Al organizador no se lo da de baja. Es una expulsión: queda registrada
 * y esa persona no puede volver a unirse (si pudiera, recuperaría sus puntos porque los
 * pronósticos se conservan, y la baja no tendría efecto). Los puestos de los demás se recalculan.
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
      expelledBy: actor.userId,
    });
    if (!removed) throw new ParticipantNotFoundError();
  }
}

/**
 * Abandono del torneo por el propio jugador: solo antes del primer partido jugado (para que nadie
 * se vaya al ver que va perdiendo). El organizador no puede abandonar su torneo. No es una
 * expulsión: puede volver a unirse.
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
      expelledBy: null,
    });
    if (!removed) throw new ParticipantNotFoundError();
  }
}
