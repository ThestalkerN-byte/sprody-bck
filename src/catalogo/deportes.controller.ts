import { Controller, Get, Header } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ListSports } from '../application/catalog/list-sports.js';
import { Public } from '../auth/public.decorator.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { SportResponseDto } from './dto/sport.response.dto.js';
import { toPublicSport } from './sport.presenter.js';

/** Catálogo público y barato: límite propio por IP, explícito por ser ruta anónima (D1). */
export const DEPORTES_POR_MINUTO = 60;

@Public()
@Throttle({ default: { limit: DEPORTES_POR_MINUTO, ttl: 60_000 } })
@ApiTags('catalogo')
@Controller('deportes')
export class DeportesController {
  constructor(private readonly listSports: ListSports) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({
    summary: 'Lista los deportes',
    description:
      'Ruta pública (no requiere Bearer). Deportes activos como array `[{ id, nombre, tipoMarcador }]`, ' +
      'ordenados por nombre, sin paginado. Los ids los genera la base y cambian entre ambientes: ' +
      'el front llena el select de deporte siempre desde acá, sin ids ni nombres fijos. ' +
      `Máximo ${DEPORTES_POR_MINUTO} pedidos por minuto por IP (429). Cache-Control: public, max-age=300.`,
  })
  @ApiOkResponse({ description: 'Deportes activos', type: SportResponseDto, isArray: true })
  @ApiErrors(429)
  async listar() {
    return (await this.listSports.execute()).map(toPublicSport);
  }
}
