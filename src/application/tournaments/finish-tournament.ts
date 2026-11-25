import { type UUID } from 'crypto';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { TournamentNotFoundError } from './errors.js';
import { assertIsOrganizer, type TournamentActor } from './tournament-access.js';

/**
 * Cierra el torneo (organizador o SADMIN). Exige que no queden partidos pendientes. Es
 * definitivo: después no se admiten altas, bajas, pronósticos, resultados ni ediciones.
 */
export class FinishTournament {
  constructor(private readonly tournaments: TournamentRepository) {}

  async execute(actor: TournamentActor, tournamentId: UUID): Promise<void> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    assertIsOrganizer(actor, tournament);
    await this.tournaments.finish(tournamentId);
  }
}
