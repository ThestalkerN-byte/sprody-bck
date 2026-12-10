import { Tournament } from '../domain/tournament/tournament.js';

export interface PublicTournament {
  id: string;
  organizadorId: string;
  deporteId: string;
  plantillaId: string | null;
  nombre: string;
  descripcion: string | null;
  cantidadRondas: number;
  formato: string;
  visibilidad: string;
  ciudad: string | null;
  complejo: string | null;
  fechaLimitePronosticos: string | null;
  criterioDesempate: string;
  puestosConPremio: number;
  /** 'activo' o 'finalizado'. */
  estado: string;
  /** Costo de inscripción en pesos; null = gratis (siempre null en un público). */
  costoInscripcion: number | null;
  /** Alias o CBU/CVU para transferir la inscripción; null si es gratis. */
  aliasTransferencia: string | null;
}

/** No incluye el token de invitación. */
export function toPublicTournament(tournament: Tournament): PublicTournament {
  return {
    id: tournament.id,
    organizadorId: tournament.organizerId,
    deporteId: tournament.sportId,
    plantillaId: tournament.templateId,
    nombre: tournament.name,
    descripcion: tournament.description,
    cantidadRondas: tournament.roundCount,
    formato: tournament.format,
    visibilidad: tournament.visibility,
    ciudad: tournament.city,
    complejo: tournament.venue,
    fechaLimitePronosticos: tournament.predictionDeadline
      ? tournament.predictionDeadline.toISOString()
      : null,
    criterioDesempate: tournament.tieBreakCriterion,
    puestosConPremio: tournament.prizePlaces,
    estado: tournament.status,
    costoInscripcion: tournament.entryFee,
    aliasTransferencia: tournament.transferAlias,
  };
}
