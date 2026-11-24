import { type SupervisorSummary } from '../domain/tournament-supervisor/supervisorSummary.js';

export interface PublicSupervisor {
  usuarioId: string;
  email: string;
  nombre: string;
  apellido: string | null;
  asignadoEn: string;
}

export function toPublicSupervisor(
  supervisor: SupervisorSummary,
): PublicSupervisor {
  return {
    usuarioId: supervisor.userId,
    // TODO(decision): ¿el listado de supervisores debe exponer el email? Pendiente de definir con el usuario.
    // oxlint-disable-next-line sprody/no-sensitive-in-presenter -- pendiente de decisión (ver TODO)
    email: supervisor.email,
    nombre: supervisor.name,
    apellido: supervisor.lastName,
    asignadoEn: supervisor.assignedAt.toISOString(),
  };
}

export function toAssignedSupervisor(
  supervisor: SupervisorSummary,
  tournamentId: string,
) {
  return { ...toPublicSupervisor(supervisor), torneoId: tournamentId };
}
