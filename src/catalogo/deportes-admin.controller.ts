import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { UUID } from 'crypto';
import {
  CreateSport,
  DeactivateSport,
  ListAllSports,
  UpdateSport,
} from '../application/catalog/manage-sports.js';
import { Roles } from '../auth/roles.decorator.js';
import { ApiErrors } from '../swagger/api-errors.decorator.js';
import { SportAdminResponseDto } from './dto/sport-admin.response.dto.js';
import { CreateSportDto, UpdateSportDto } from './dto/sport-input.dto.js';
import { toAdminSport } from './sport.presenter.js';

/** ABM del catálogo de deportes: solo SADMIN (el catálogo es compartido por todos los organizadores). */
@ApiBearerAuth()
@ApiTags('catalogo')
@Roles('SADMIN')
@Controller('deportes')
export class DeportesAdminController {
  constructor(
    private readonly listAll: ListAllSports,
    private readonly createSport: CreateSport,
    private readonly updateSport: UpdateSport,
    private readonly deactivateSport: DeactivateSport,
  ) {}

  @Get('admin')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary: 'Lista todos los deportes (ABM)',
    description: 'Solo SADMIN. Incluye los dados de baja (`activo: false`). Ordenados por nombre.',
  })
  @ApiOkResponse({ type: SportAdminResponseDto, isArray: true })
  @ApiErrors(401)
  async listar() {
    return (await this.listAll.execute()).map(toAdminSport);
  }

  @Post()
  @ApiOperation({
    summary: 'Crea un deporte',
    description: 'Solo SADMIN. Nace activo. 409 si ya existe uno con ese nombre (sin distinguir mayúsculas, aunque esté dado de baja).',
  })
  @ApiCreatedResponse({ type: SportAdminResponseDto })
  @ApiErrors(400, 401, 409)
  async crear(@Body() body: CreateSportDto) {
    const sport = await this.createSport.execute({ name: body.nombre, markerType: body.tipoMarcador });
    return toAdminSport(sport);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edita un deporte',
    description:
      'Solo SADMIN. Parcial: `nombre`, `tipoMarcador`, `activo` (true reactiva una baja). ' +
      '409 si el nombre ya existe o si se cambia el tipo de marcador de un deporte que ya usan torneos.',
  })
  @ApiOkResponse({ type: SportAdminResponseDto })
  @ApiErrors(400, 401, 404, 409)
  async editar(@Param('id', ParseUUIDPipe) id: string, @Body() body: UpdateSportDto) {
    const sport = await this.updateSport.execute(id as UUID, {
      name: body.nombre,
      markerType: body.tipoMarcador,
      active: body.activo,
    });
    return toAdminSport(sport);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Da de baja un deporte',
    description:
      'Solo SADMIN. Baja lógica (`activo = false`): deja de listarse en GET /deportes y no se puede elegir ' +
      'en torneos nuevos; los torneos existentes lo conservan. Idempotente. Se reactiva con PATCH `activo: true`.',
  })
  @ApiNoContentResponse({ description: 'Dado de baja' })
  @ApiErrors(400, 401, 404)
  async eliminar(@Param('id', ParseUUIDPipe) id: string) {
    await this.deactivateSport.execute(id as UUID);
  }
}
