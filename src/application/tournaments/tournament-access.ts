import { UUID } from 'crypto';
import { Tournament } from '../../domain/tournament/tournament.js';
import { TournamentSupervisorRepository } from '../../domain/tournament-join-request/tournament-supervisor.repository.js';
import { NotAllowedToManageTournamentError, NotTournamentOrganizerError } from './errors.js';

export interface TournamentActor {
  userId: UUID;
  roles: string[];
}

/** SADMIN, organizador del torneo o supervisor asignado a ese torneo. */
export async function canManage(
  actor: TournamentActor,
  tournament: Tournament,
  supervisors: TournamentSupervisorRepository,
): Promise<boolean> {
  if (actor.roles.includes('SADMIN')) return true;
  if (tournament.organizerId === actor.userId) return true;
  return supervisors.isSupervisorOf(tournament.id, actor.userId);
}

/** Igual que `canManage`, pero lanza NotAllowedToManageTournamentError. */
export async function assertCanManage(
  actor: TournamentActor,
  tournament: Tournament,
  supervisors: TournamentSupervisorRepository,
): Promise<void> {
  if (await canManage(actor, tournament, supervisors)) return;
  throw new NotAllowedToManageTournamentError();
}

/** SADMIN u organizador del torneo (un supervisor no alcanza). */
export function assertIsOrganizer(actor: TournamentActor, tournament: Tournament): void {
  if (actor.roles.includes('SADMIN')) return;
  if (tournament.organizerId === actor.userId) return;
  throw new NotTournamentOrganizerError();
}
