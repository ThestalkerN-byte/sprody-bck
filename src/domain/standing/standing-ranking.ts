import { type UUID } from 'crypto';

/** Fila del ranking de un torneo (proyección de lectura; no incluye email). */
export interface StandingRow {
  /** Puesto global (RANK): los empatados comparten puesto y el siguiente salta. */
  position: number;
  user: { id: UUID; firstName: string; lastName: string | null };
  points: number;
  /** Pronósticos con marcador exacto en partidos jugados. */
  exactHits: number;
  /** Pronósticos que acertaron el ganador o empate (incluye los exactos). */
  winnerHits: number;
  /** Pronósticos de partidos ya jugados. */
  evaluated: number;
}

export interface StandingSearchCriteria {
  /** Texto que se busca en nombre y apellido. */
  text?: string;
  /** Email exacto (sin distinguir mayúsculas). Solo para quien gestiona el torneo. */
  email?: string;
}
