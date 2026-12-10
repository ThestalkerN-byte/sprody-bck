import { Module } from '@nestjs/common';
import { ListScoringTemplates } from '../application/catalog/list-scoring-templates.js';
import { ListSports } from '../application/catalog/list-sports.js';
import {
  CreateSport,
  DeactivateSport,
  ListAllSports,
  UpdateSport,
} from '../application/catalog/manage-sports.js';
import { ScoringTemplateRepository } from '../domain/scoring-template/scoring-template.repository.js';
import { SportRepository } from '../domain/sport/sport.repository.js';
import { DatabaseModule } from '../infrastructure/database/database.module.js';
import { PgScoringTemplateRepository } from '../infrastructure/persistence/pg-scoring-template.repository.js';
import { PgSportRepository } from '../infrastructure/persistence/pg-sport.repository.js';
import { DeportesAdminController } from './deportes-admin.controller.js';
import { DeportesController } from './deportes.controller.js';
import { PlantillasController } from './plantillas.controller.js';

/** Catálogo: GET /deportes (público), ABM de deportes (SADMIN) y GET /plantillas. */
@Module({
  imports: [DatabaseModule],
  controllers: [DeportesAdminController, DeportesController, PlantillasController],
  providers: [
    { provide: SportRepository, useClass: PgSportRepository },
    { provide: ScoringTemplateRepository, useClass: PgScoringTemplateRepository },
    {
      provide: ListSports,
      useFactory: (s: SportRepository) => new ListSports(s),
      inject: [SportRepository],
    },
    {
      provide: ListAllSports,
      useFactory: (s: SportRepository) => new ListAllSports(s),
      inject: [SportRepository],
    },
    {
      provide: CreateSport,
      useFactory: (s: SportRepository) => new CreateSport(s),
      inject: [SportRepository],
    },
    {
      provide: UpdateSport,
      useFactory: (s: SportRepository) => new UpdateSport(s),
      inject: [SportRepository],
    },
    {
      provide: DeactivateSport,
      useFactory: (s: SportRepository) => new DeactivateSport(s),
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
