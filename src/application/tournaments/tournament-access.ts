import { UUID } from 'crypto';
import { Tournament } from '../../domain/tournament/tournament.js';
import { TournamentParticipantRepository } from '../../domain/tournament-join-request/tournament-participant.repository.js';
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

/**
 * Quién ve los datos de un torneo (posiciones, equipos, fixture): un público lo ve cualquiera,
 * incluso sin sesión; un privado, SADMIN, organizador, supervisores y participantes.
 * Devuelve también si el actor gestiona el torneo.
 */
export async function tournamentViewAccess(
  actor: TournamentActor | null,
  tournament: Tournament,
  supervisors: TournamentSupervisorRepository,
  participants: TournamentParticipantRepository,
): Promise<{ canView: boolean; manager: boolean }> {
  const manager = actor ? await canManage(actor, tournament, supervisors) : false;
  if (tournament.visibility === 'publico' || manager) return { canView: true, manager };
  if (!actor) return { canView: false, manager };
  return { canView: await participants.exists(tournament.id, actor.userId), manager };
}
