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
    // Decidido (2026-11-25): el email se devuelve porque este presenter solo lo usan endpoints de
    // backoffice para gestores (ListSupervisors/AssignSupervisor exigen assertCanManage/organizador).
    // oxlint-disable-next-line sprody/no-sensitive-in-presenter -- backoffice: solo gestores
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
