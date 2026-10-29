import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import { GeoService } from './geo.service.js';

@Public()
@ApiTags('geo')
@Controller('geo')
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Get('paises')
  @ApiOperation({ summary: 'Lista los países' })
  countries() {
    return this.geo.countries();
  }

  @Get('paises/:paisId/provincias')
  @ApiOperation({ summary: 'Lista las provincias de un país' })
  provinces(@Param('paisId') paisId: string) {
    return this.geo.provinces(paisId);
  }

  @Get('paises/:paisId/provincias/:provinciaId/ciudades')
  @ApiOperation({ summary: 'Lista las ciudades de una provincia' })
  cities(
    @Param('paisId') paisId: string,
    @Param('provinciaId') provinciaId: string,
  ) {
    return this.geo.cities(paisId, provinciaId);
  }
}
