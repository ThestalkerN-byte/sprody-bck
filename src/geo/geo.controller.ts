import { Controller, Get, Param } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/public.decorator.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { GeoOptionResponseDto } from './geo-option.response.dto.js';
import { GeoService } from './geo.service.js';

/** Catálogo público y barato: límite propio por IP, explícito por ser ruta anónima. */
export const GEO_POR_MINUTO = 60;

@Public()
@Throttle({ default: { limit: GEO_POR_MINUTO, ttl: 60_000 } })
@ApiTags('geo')
@Controller('geo')
export class GeoController {
  constructor(private readonly geo: GeoService) {}

  @Get('paises')
  @ApiOperation({
    summary: 'Lista los países',
    description:
      'Ruta pública (no requiere Bearer). Devuelve los países disponibles como pares { id, nombre }, para armar la ubicación del registro y del perfil.',
  })
  @ApiOkResponse({ description: 'Lista de países', type: GeoOptionResponseDto, isArray: true })
  countries() {
    return this.geo.countries();
  }

  @Get('paises/:paisId/provincias')
  @ApiOperation({
    summary: 'Lista las provincias de un país',
    description:
      'Ruta pública (no requiere Bearer). Devuelve las provincias del país indicado como pares { id, nombre }.',
  })
  @ApiParam({ name: 'paisId', description: 'Identificador del país (entero positivo)', example: 11 })
  @ApiOkResponse({ description: 'Lista de provincias', type: GeoOptionResponseDto, isArray: true })
  @ApiErrors(400)
  provinces(@Param('paisId') paisId: string) {
    return this.geo.provinces(paisId);
  }

  @Get('paises/:paisId/provincias/:provinciaId/ciudades')
  @ApiOperation({
    summary: 'Lista las ciudades de una provincia',
    description:
      'Ruta pública (no requiere Bearer). Devuelve las ciudades de la provincia indicada como pares { id, nombre }.',
  })
  @ApiParam({ name: 'paisId', description: 'Identificador del país (entero positivo)', example: 11 })
  @ApiParam({
    name: 'provinciaId',
    description: 'Identificador de la provincia (entero positivo)',
    example: 3656,
  })
  @ApiOkResponse({ description: 'Lista de ciudades', type: GeoOptionResponseDto, isArray: true })
  @ApiErrors(400)
  cities(
    @Param('paisId') paisId: string,
    @Param('provinciaId') provinciaId: string,
  ) {
    return this.geo.cities(paisId, provinciaId);
  }
}
