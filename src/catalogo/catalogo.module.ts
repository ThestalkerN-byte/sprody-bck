import { Module } from '@nestjs/common';
import { ListScoringTemplates } from '../application/catalog/list-scoring-templates.js';
import { ListSports } from '../application/catalog/list-sports.js';
import { ScoringTemplateRepository } from '../domain/scoring-template/scoring-template.repository.js';
import { SportRepository } from '../domain/sport/sport.repository.js';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { PgScoringTemplateRepository } from '../infrastructure/persistence/pg-scoring-template.repository.js';
import { PgSportRepository } from '../infrastructure/persistence/pg-sport.repository.js';
import { DeportesController } from './deportes.controller.js';
import { PlantillasController } from './plantillas.controller.js';

/** Catálogo de solo lectura: GET /deportes y GET /plantillas. */
@Module({
  imports: [DatabaseModule],
  controllers: [DeportesController, PlantillasController],
  providers: [
    { provide: SportRepository, useClass: PgSportRepository },
    { provide: ScoringTemplateRepository, useClass: PgScoringTemplateRepository },
    {
      provide: ListSports,
      useFactory: (s: SportRepository) => new ListSports(s),
      inject: [SportRepository],
    },
    {
      provide: ListScoringTemplates,
      useFactory: (t: ScoringTemplateRepository) => new ListScoringTemplates(t),
      inject: [ScoringTemplateRepository],
    },
  ],
})
export class CatalogoModule {}
