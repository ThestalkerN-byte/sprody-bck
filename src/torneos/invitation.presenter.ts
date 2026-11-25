export function toInvitationCreated(result: { token: string }) {
  return { token: result.token, ruta: `/torneos/invitacion/${result.token}` };
}

export function toInvitationTarget(result: {
  tournamentId: string;
  name: string;
}) {
  return {
    torneoId: result.tournamentId,
    nombre: result.name,
    redirigirA: `/torneos/${result.tournamentId}`,
  };
}
