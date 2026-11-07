import {
  Controller,
  NotImplementedException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/roles.decorator.js';

const NO_IMPLEMENTADO = 'Todavía no implementado';

@ApiTags('torneos')
@Controller('torneos')
export class TorneosController {
  @Post()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Crear torneo' })
  crear(): never {
    throw new NotImplementedException(NO_IMPLEMENTADO);
  }

  @Patch(':torneoId')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Gestionar torneo' })
  gestionar(@Param('torneoId', ParseUUIDPipe) _torneoId: string): never {
    throw new NotImplementedException(NO_IMPLEMENTADO);
  }

  @Post(':torneoId/unirse')
  @Roles('JUGADOR')
  @ApiOperation({ summary: 'Unirse a un torneo (el jugador participa de él)' })
  unirse(@Param('torneoId', ParseUUIDPipe) _torneoId: string): never {
    throw new NotImplementedException(NO_IMPLEMENTADO);
  }
}
