import { Module } from '@nestjs/common';
import { GeoRepository } from '../domain/auth/geo.repository.js';
import { LibraryGeoRepository } from '../infrastructure/geo/library-geo.repository.js';
import { GeoController } from './geo.controller.js';
import { GeoService } from './geo.service.js';

@Module({
  controllers: [GeoController],
  providers: [
    GeoService,
    { provide: GeoRepository, useClass: LibraryGeoRepository },
  ],
  exports: [GeoRepository],
})
export class GeoModule {}
