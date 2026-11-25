import { UUID } from 'crypto';
import { TokenIssuer } from '../../domain/auth/token-issuer.js';
import { TournamentRepository } from '../../domain/tournament-join-request/tournament.repository.js';
import {
  TournamentFinishedError,
  TournamentNotFoundError,
  TournamentNotPrivateError,
} from './errors.js';
import { assertIsOrganizer, type TournamentActor } from './tournament-access.js';

/** Genera (o reemplaza) el link de invitación; solo organizador o SADMIN. */
export class GenerateInvitationLink {
  constructor(
    private readonly tournaments: TournamentRepository,
    private readonly tokens: TokenIssuer,
  ) {}

  async execute(actor: TournamentActor, tournamentId: UUID): Promise<{ token: string }> {
    const tournament = await this.tournaments.findById(tournamentId);
    if (!tournament) throw new TournamentNotFoundError();
    assertIsOrganizer(actor, tournament);
    if (tournament.isFinished) throw new TournamentFinishedError();
    if (tournament.visibility !== 'privado') throw new TournamentNotPrivateError();

    const { token } = this.tokens.createOpaqueToken();
    await this.tournaments.setInvitationToken(tournamentId, token);
    return { token };
  }
}
