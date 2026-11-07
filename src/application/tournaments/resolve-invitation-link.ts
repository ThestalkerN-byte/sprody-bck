import { UUID } from 'crypto';
import { type TournamentVisibility } from '../../domain/tournament/iTournament.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import { InvitationLinkNotFoundError } from './errors.js';

/** Solo ubica el torneo del link: no agrega al usuario ni crea solicitudes. */
export class ResolveInvitationLink {
  constructor(private readonly tournaments: TournamentRepository) {}

  async execute(
    token: string,
  ): Promise<{ tournamentId: UUID; name: string; visibility: TournamentVisibility }> {
    const tournament = await this.tournaments.findByInvitationToken(token);
    if (!tournament) throw new InvitationLinkNotFoundError();
    return {
      tournamentId: tournament.id,
      name: tournament.name,
      visibility: tournament.visibility,
    };
  }
}
