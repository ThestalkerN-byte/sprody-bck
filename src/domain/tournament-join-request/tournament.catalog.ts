import { UUID } from 'crypto';

/** Consulta de deportes y plantillas de puntuación disponibles (activos). */
export abstract class TournamentCatalog {
  abstract isSportAvailable(id: UUID): Promise<boolean>;
  abstract isTemplateAvailable(id: UUID): Promise<boolean>;
}
